/* Runs JavaScript in the browser, in a Web Worker so an endless loop never
 * freezes the page (the page stops it by ending the worker).
 * It offers the parts of Node that beginner and contest programs use:
 * console, process.stdout/stdin, require("fs").readFileSync(0) and require("readline").
 *
 * Message in:   { type: "run", code, stdin }
 * Messages out: { type: "started" }, { type: "stdout" | "stderr", text }, { type: "stdin-echo", text },
 *               { type: "done", exitCode }
 */

const post = (msg) => self.postMessage(msg)

class ExitSignal {
    constructor(code) {
        this.code = code
    }
}

// Formats values roughly the way Node's console.log does.
const format = (value, depth = 0, seen = new WeakSet()) => {
    if (typeof value === "string") return depth === 0 ? value : JSON.stringify(value)
    if (value === null || value === undefined || typeof value === "number" || typeof value === "boolean")
        return String(value)
    if (typeof value === "bigint") return `${value}n`
    if (typeof value === "symbol") return value.toString()
    if (typeof value === "function") return `[Function: ${value.name || "(anonymous)"}]`
    if (value instanceof Error) return value.stack || `${value.name}: ${value.message}`
    if (seen.has(value)) return "[Circular]"
    if (depth > 3) return Array.isArray(value) ? "[Array]" : "[Object]"
    seen.add(value)
    if (Array.isArray(value)) return `[ ${value.map((v) => format(v, depth + 1, seen)).join(", ")} ]`
    if (value instanceof Map)
        return `Map(${value.size}) { ${[...value].map(([k, v]) => `${format(k, depth + 1, seen)} => ${format(v, depth + 1, seen)}`).join(", ")} }`
    if (value instanceof Set) return `Set(${value.size}) { ${[...value].map((v) => format(v, depth + 1, seen)).join(", ")} }`
    if (value instanceof Date) return value.toISOString()
    const entries = Object.keys(value).map((k) => `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${format(value[k], depth + 1, seen)}`)
    const name = value.constructor && value.constructor !== Object ? `${value.constructor.name} ` : ""
    return entries.length ? `${name}{ ${entries.join(", ")} }` : `${name}{}`
}

const formatArgs = (args) => {
    if (typeof args[0] === "string" && /%[sdifoOj%]/.test(args[0])) {
        let i = 1
        const first = args[0].replace(/%([sdifoOj%])/g, (m, f) => {
            if (f === "%") return "%"
            if (i >= args.length) return m
            const v = args[i++]
            if (f === "d" || f === "i") return String(parseInt(v, 10))
            if (f === "f") return String(parseFloat(v))
            if (f === "s") return typeof v === "string" ? v : format(v, 1)
            return format(v, 1)
        })
        return [first, ...args.slice(i).map((a) => format(a))].join(" ")
    }
    return args.map((a) => format(a)).join(" ")
}

// The program is wrapped in a function, which adds 2 lines before it.
const WRAPPER_LINES = 2

// Keeps only the stack lines that point into the user's program, with its real line numbers.
const cleanStack = (err) => {
    const lines = String(err.stack).split("\n")
    const isFrame = (l) => /^\s+at\s/.test(l) || /@/.test(l)
    const message = lines.filter((l) => !isFrame(l)).join("\n") || `${err.name}: ${err.message}`
    const frames = lines
        .filter((l) => isFrame(l) && l.includes("main.js:"))
        .map((l) => l.replace(/main\.js:(\d+)/, (_m, n) => `main.js:${Math.max(1, Number(n) - WRAPPER_LINES)}`))
    return [message, ...frames].join("\n")
}

const run = async ({ code, stdin }) => {
    const input = stdin || ""
    let inputPos = 0
    // Work that may still call back (timers, readline, fetch). The run ends when it reaches 0.
    let pending = 0
    let mainDone = false
    let finished = false

    const finish = (exitCode) => {
        if (finished) return
        finished = true
        post({ type: "done", exitCode })
    }
    const checkDone = () => {
        if (mainDone && pending === 0) finish(0)
    }
    const fail = (err) => {
        if (err instanceof ExitSignal) return finish(err.code)
        post({ type: "stderr", text: `${err && err.stack ? cleanStack(err) : `Uncaught ${format(err)}`}\n` })
        finish(1)
    }
    // Runs a callback from a timer or an event, turning errors into output.
    const guard = (fn) => (...args) => {
        if (finished) return
        try {
            return fn(...args)
        } catch (err) {
            fail(err)
        }
    }

    const readLine = () => {
        if (inputPos >= input.length) return null
        let end = input.indexOf("\n", inputPos)
        if (end === -1) end = input.length
        const line = input.slice(inputPos, end).replace(/\r$/, "")
        inputPos = end + 1
        post({ type: "stdin-echo", text: `${line}\n` })
        return line
    }
    const readAll = () => {
        const rest = input.slice(inputPos)
        inputPos = input.length
        return rest
    }

    const write = (type) => (...args) => post({ type, text: `${formatArgs(args)}\n` })
    const fakeConsole = {
        log: write("stdout"),
        info: write("stdout"),
        debug: write("stdout"),
        table: write("stdout"),
        dir: write("stdout"),
        error: write("stderr"),
        warn: write("stderr"),
        trace: write("stderr"),
        assert: (ok, ...args) => {
            if (!ok) post({ type: "stderr", text: `Assertion failed${args.length ? `: ${formatArgs(args)}` : ""}\n` })
        },
        time: () => {},
        timeEnd: () => {},
    }

    const timers = new Map()
    const fakeSetTimeout = (fn, ms, ...args) => {
        pending++
        const id = setTimeout(() => {
            timers.delete(id)
            pending--
            guard(fn)(...args)
            checkDone()
        }, ms)
        timers.set(id, "timeout")
        return id
    }
    const fakeClearTimeout = (id) => {
        if (timers.get(id) === "timeout") {
            clearTimeout(id)
            timers.delete(id)
            pending--
            checkDone()
        }
    }
    const fakeSetInterval = (fn, ms, ...args) => {
        pending++
        const id = setInterval(() => guard(fn)(...args), ms)
        timers.set(id, "interval")
        return id
    }
    const fakeClearInterval = (id) => {
        if (timers.get(id) === "interval") {
            clearInterval(id)
            timers.delete(id)
            pending--
            checkDone()
        }
    }

    const makeReadline = () => ({
        createInterface: () => {
            const listeners = { line: [], close: [] }
            const questions = []
            let closed = false
            let iterating = false
            pending++
            const rl = {
                on(event, fn) {
                    ;(listeners[event] = listeners[event] || []).push(fn)
                    return rl
                },
                once(event, fn) {
                    return rl.on(event, fn)
                },
                question(prompt, cb) {
                    post({ type: "stdout", text: String(prompt) })
                    questions.push(cb)
                },
                setPrompt() {},
                prompt() {},
                close() {
                    if (closed) return
                    closed = true
                    listeners.close.forEach((fn) => guard(fn)())
                    pending--
                    checkDone()
                },
                [Symbol.asyncIterator]: async function* () {
                    iterating = true
                    let line
                    while (!closed && (line = readLine()) !== null) yield line
                    rl.close()
                },
            }
            // Hands input lines to the program, like Node does when stdin is a file:
            // to "line" listeners and question() callbacks, then "close" at the end.
            const step = () => {
                if (closed || finished || iterating) return
                const wantsLine = questions.length > 0 || listeners.line.length > 0
                if (!wantsLine) {
                    // Nobody is reading yet; at the end of the input, close like Node.
                    if (inputPos >= input.length && mainDone) return rl.close()
                    return setTimeout(step, 10)
                }
                const line = readLine()
                if (line === null) {
                    if (questions.length > 0) {
                        post({
                            type: "stderr",
                            text: "Your program asked for more input than the Input box has. Type each answer on its own line in the Input box, then press Run again.\n",
                        })
                    }
                    return rl.close()
                }
                if (questions.length > 0) guard(questions.shift())(line)
                else listeners.line.forEach((fn) => guard(fn)(line))
                setTimeout(step, 0)
            }
            setTimeout(step, 0)
            return rl
        },
    })

    const modules = {
        fs: {
            readFileSync: (file, enc) => {
                if (file === 0 || file === "/dev/stdin") return readAll()
                throw new Error(`Files can't be read when JavaScript runs in the browser: ${file}`)
            },
        },
        readline: makeReadline(),
        process: null,
        util: { format: (...a) => formatArgs(a), inspect: (v) => format(v, 1) },
    }

    const fakeProcess = {
        argv: ["node", "main.js"],
        env: {},
        platform: "browser",
        exitCode: undefined,
        exit: (code) => {
            throw new ExitSignal(code ?? fakeProcess.exitCode ?? 0)
        },
        stdout: { write: (s) => (post({ type: "stdout", text: String(s) }), true) },
        stderr: { write: (s) => (post({ type: "stderr", text: String(s) }), true) },
        stdin: { fd: 0 },
        nextTick: (fn, ...args) => Promise.resolve().then(() => guard(fn)(...args)),
        hrtime: { bigint: () => BigInt(Math.round(performance.now() * 1e6)) },
        memoryUsage: () => ({}),
    }
    modules.process = fakeProcess

    const fakeRequire = (name) => {
        const key = String(name).replace(/^node:/, "")
        if (key in modules) return modules[key]
        throw new Error(`Cannot find module '${name}' (only fs, readline and util work when JavaScript runs in the browser)`)
    }
    const fakePrompt = (message) => {
        if (message) post({ type: "stdout", text: `${message} ` })
        return readLine()
    }
    const trackedFetch = (...args) => {
        pending++
        return fetch(...args).finally(() => {
            pending--
            setTimeout(checkDone, 0)
        })
    }

    self.addEventListener("unhandledrejection", (event) => {
        event.preventDefault()
        fail(event.reason)
    })

    const names = ["console", "require", "process", "module", "exports", "prompt", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "fetch"]
    const values = [fakeConsole, fakeRequire, fakeProcess, { exports: {} }, {}, fakePrompt, fakeSetTimeout, fakeClearTimeout, fakeSetInterval, fakeClearInterval, trackedFetch]

    let program
    try {
        const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
        program = new AsyncFunction(...names, `${code}\n//# sourceURL=main.js`)
    } catch (err) {
        post({ type: "stderr", text: `${err && err.name ? err.name : "SyntaxError"}: ${err && err.message}\n` })
        return finish(1)
    }
    post({ type: "started" })
    try {
        await program(...values)
        mainDone = true
        if (fakeProcess.exitCode) return finish(fakeProcess.exitCode)
        checkDone()
    } catch (err) {
        fail(err)
    }
}

self.onmessage = (event) => {
    const msg = event.data || {}
    if (msg.type === "run") run(msg)
}
