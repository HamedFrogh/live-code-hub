import {
    OutputChunk,
    OutputStream,
    RunContext as RunContextType,
    RunStatus,
    ServerLanguage,
} from "@/types/run"
import { FileSystemItem } from "@/types/file"
import { authHeaders } from "@/utils/authUtils"
import { COMPANION_EXTENSIONS, extensionOf, getRunTarget } from "@/utils/runLanguages"
import { WandboxUnreachable, loadWandboxLanguages, prepareJava, runOnWandbox } from "@/utils/wandbox"
import axios from "axios"
import {
    ReactNode,
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react"
import { useFileSystem } from "./FileContext"

const RunCodeContext = createContext<RunContextType | null>(null)

export const useRunCode = () => {
    const context = useContext(RunCodeContext)
    if (context === null) {
        throw new Error(
            "useRunCode must be used within a RunCodeContextProvider",
        )
    }
    return context
}

// A program running in the browser is stopped after this long.
const BROWSER_TIME_LIMIT_MS = 30000
// More output than this is cut, so an endless print loop can't freeze the page.
const MAX_OUTPUT_CHARS = 200000
// A program sent to Wandbox is stopped after this long.
const REMOTE_TIME_LIMIT_MS = 40000
// Files beyond this total size aren't copied into the Python file system.
const MAX_PROJECT_CHARS = 2 * 1024 * 1024

type WorkerKind = "python" | "javascript"

const WORKER_URLS: Record<WorkerKind, string> = {
    python: "/runners/python-worker.js",
    javascript: "/runners/js-worker.js",
}

interface ProjectFile {
    id: string
    path: string
    content: string
}

// All files in the project with their paths, e.g. "utils/helpers.py".
const flattenFiles = (item: FileSystemItem, prefix = ""): ProjectFile[] => {
    if (item.type === "file") {
        return [{ id: item.id, path: `${prefix}${item.name}`, content: item.content ?? "" }]
    }
    return (item.children || []).flatMap((child) =>
        flattenFiles(child, child.type === "directory" ? `${prefix}${child.name}/` : prefix),
    )
}

const serverErrorMessage = (error: any): string => {
    if (axios.isCancel(error)) return ""
    const status = error?.response?.status
    const message = error?.response?.data?.message
    if (status === 401) return "Please log in again to run this language."
    if (message) return message
    if (!error?.response) {
        return "The server can't be reached. It may be waking up; please try again in a minute."
    }
    return `Running the code failed (HTTP ${status}).`
}

const RunCodeContextProvider = ({ children }: { children: ReactNode }) => {
    const { activeFile, fileStructure } = useFileSystem()
    const [input, setInput] = useState<string>("")
    const [output, setOutput] = useState<OutputChunk[]>([])
    const [status, setStatus] = useState<RunStatus>("idle")
    const [exitCode, setExitCode] = useState<number | null>(null)
    const [durationMs, setDurationMs] = useState<number | null>(null)
    const [serverLanguages, setServerLanguages] = useState<ServerLanguage[]>([])
    const [isConsoleOpen, setIsConsoleOpen] = useState<boolean>(false)

    const workers = useRef<Partial<Record<WorkerKind, Worker>>>({})
    const pendingChunks = useRef<OutputChunk[]>([])
    const outputSize = useRef(0)
    const flushScheduled = useRef(false)
    // Ends the current run; set while a run is in progress.
    const stopCurrent = useRef<(() => void) | null>(null)

    // Set when the browser can't reach Wandbox, so runs go through the server instead.
    const directBroken = useRef(false)

    useEffect(() => {
        // Ask Wandbox for its compilers directly; if that fails, ask the server.
        loadWandboxLanguages()
            .then((languages) => {
                if (languages.length === 0) throw new Error("no languages")
                setServerLanguages(languages)
            })
            .catch(() => {
                directBroken.current = true
                axios
                    .get("/api/run/languages")
                    .then((res) => setServerLanguages(res.data?.languages || []))
                    .catch((error) => console.warn("Couldn't load the server languages:", error?.message))
            })
    }, [])

    const target = useMemo(
        () =>
            activeFile
                ? getRunTarget(activeFile.name, activeFile.content || "", serverLanguages)
                : null,
        [activeFile, serverLanguages],
    )

    const getWorker = useCallback((kind: WorkerKind): Worker => {
        let worker = workers.current[kind]
        if (!worker) {
            // Pyodide only works in a module worker; the JavaScript runner is a classic one.
            worker = new Worker(WORKER_URLS[kind], { type: kind === "python" ? "module" : "classic" })
            workers.current[kind] = worker
        }
        return worker
    }, [])

    const killWorker = useCallback((kind: WorkerKind) => {
        workers.current[kind]?.terminate()
        delete workers.current[kind]
    }, [])

    // Start Python in the background when a Python file is open, so Run is quick.
    const wantsPython = target?.id === "python" && target.where === "browser"
    useEffect(() => {
        if (wantsPython && !workers.current.python) {
            getWorker("python").postMessage({ type: "preload" })
        }
    }, [wantsPython, getWorker])

    useEffect(() => {
        const current = workers.current
        return () => {
            Object.values(current).forEach((w) => w?.terminate())
        }
    }, [])

    // Output arrives in many small pieces; add them to the screen once per frame.
    const flush = useCallback(() => {
        flushScheduled.current = false
        const chunks = pendingChunks.current
        if (chunks.length === 0) return
        pendingChunks.current = []
        setOutput((prev) => {
            const next = [...prev]
            for (const chunk of chunks) {
                const last = next[next.length - 1]
                if (last && last.stream === chunk.stream) {
                    next[next.length - 1] = { ...last, text: last.text + chunk.text }
                } else {
                    next.push(chunk)
                }
            }
            return next
        })
    }, [])

    const append = useCallback(
        (stream: OutputStream, text: string) => {
            if (!text) return
            pendingChunks.current.push({ stream, text })
            outputSize.current += text.length
            if (!flushScheduled.current) {
                flushScheduled.current = true
                requestAnimationFrame(flush)
            }
        },
        [flush],
    )

    const finish = useCallback(
        (newStatus: RunStatus, code: number | null, startedAt: number) => {
            stopCurrent.current = null
            setExitCode(code)
            setDurationMs(Date.now() - startedAt)
            setStatus(newStatus)
            flush()
        },
        [flush],
    )

    const runInBrowser = useCallback(
        (kind: WorkerKind, message: Record<string, unknown>, startedAt: number) => {
            const worker = getWorker(kind)
            let timer: ReturnType<typeof setTimeout> | undefined
            let ended = false

            const end = (newStatus: RunStatus, code: number | null, note?: string) => {
                if (ended) return
                ended = true
                clearTimeout(timer)
                worker.onmessage = null
                worker.onerror = null
                if (note) append("system", note)
                finish(newStatus, code, startedAt)
            }

            stopCurrent.current = () => {
                killWorker(kind)
                end("stopped", null, "\nStopped.")
            }

            worker.onmessage = (event: MessageEvent) => {
                const msg = event.data || {}
                switch (msg.type) {
                    case "status":
                        append("system", `${msg.text}\n`)
                        break
                    case "started":
                        timer = setTimeout(() => {
                            killWorker(kind)
                            end(
                                "stopped",
                                null,
                                `\nStopped after ${BROWSER_TIME_LIMIT_MS / 1000} seconds. Does your program have an endless loop?`,
                            )
                        }, BROWSER_TIME_LIMIT_MS)
                        break
                    case "stdout":
                    case "stderr":
                    case "stdin-echo":
                        append(msg.type === "stdin-echo" ? "stdin" : msg.type, msg.text)
                        if (outputSize.current > MAX_OUTPUT_CHARS) {
                            killWorker(kind)
                            end("stopped", null, "\nStopped: the program printed too much output.")
                        }
                        break
                    case "done":
                        end(msg.exitCode === 0 ? "success" : "error", msg.exitCode ?? null)
                        break
                    case "fatal":
                        killWorker(kind)
                        end("error", null, `${msg.message}\n`)
                        break
                }
            }
            worker.onerror = (event: ErrorEvent) => {
                event.preventDefault()
                killWorker(kind)
                end("error", null, `The runner stopped unexpectedly: ${event.message || "unknown error"}\n`)
            }
            worker.postMessage(message)
        },
        [append, finish, getWorker, killWorker],
    )

    const runOnServer = useCallback(
        async (
            projectFiles: ProjectFile[],
            mainName: string,
            mainContent: string,
            langId: string,
            startedAt: number,
        ) => {
            const controller = new AbortController()
            let stopped = false
            stopCurrent.current = () => {
                stopped = true
                controller.abort()
                append("system", "\nStopped.")
                finish("stopped", null, startedAt)
            }
            const companions = COMPANION_EXTENSIONS[langId] || []
            const files = projectFiles
                .filter((f) => companions.includes(extensionOf(f.path)))
                .map((f) => ({ name: f.path.split("/").pop() || f.path, content: f.content }))

            try {
                const res = await axios.post(
                    "/api/run",
                    { main: { name: mainName, content: mainContent }, files, stdin: input },
                    { headers: authHeaders(), signal: controller.signal, timeout: 90000 },
                )
                if (stopped) return
                const data = res.data
                append("system", `${data.language}${data.version ? ` (${data.version})` : ""}\n`)
                if (data.compile) {
                    append("stdout", data.compile.stdout)
                    append("stderr", data.compile.stderr)
                }
                if (!data.run) {
                    append("system", "\nThe program didn't compile. Fix the errors above and press Run again.")
                    finish("error", data.compile?.exitCode ?? 1, startedAt)
                    return
                }
                append("stdout", data.run.stdout)
                append("stderr", data.run.stderr)
                if (data.run.signal) append("system", `\nThe program was stopped (${data.run.signal}).`)
                const code = typeof data.run.exitCode === "number" ? data.run.exitCode : null
                finish(code === 0 ? "success" : "error", code, startedAt)
            } catch (error) {
                if (stopped) return
                const message = serverErrorMessage(error)
                if (message) append("stderr", `${message}\n`)
                finish("error", null, startedAt)
            }
        },
        [append, finish, input],
    )

    // Languages other than Python and JavaScript: straight from the browser to
    // Wandbox when possible (fast, output streams in), otherwise through the server.
    const runRemote = useCallback(
        async (
            projectFiles: ProjectFile[],
            mainName: string,
            mainContent: string,
            langId: string,
            startedAt: number,
        ) => {
            let lang = serverLanguages.find((l) => l.id === langId)
            if (!lang?.compiler && !directBroken.current) {
                // The language list may still be loading.
                try {
                    const languages = await loadWandboxLanguages()
                    lang = languages.find((l) => l.extensions.includes(extensionOf(mainName))) || lang
                } catch {
                    directBroken.current = true
                }
            }
            if (!lang?.compiler || directBroken.current) {
                append("system", "Running on the server...\n")
                return runOnServer(projectFiles, mainName, mainContent, langId, startedAt)
            }

            const controller = new AbortController()
            let ended = false
            let timedOut = false
            const end = (newStatus: RunStatus, code: number | null, note?: string) => {
                if (ended) return
                ended = true
                clearTimeout(timer)
                if (note) append("system", note)
                finish(newStatus, code, startedAt)
            }
            const timer = setTimeout(() => {
                timedOut = true
                controller.abort()
            }, REMOTE_TIME_LIMIT_MS)
            stopCurrent.current = () => {
                controller.abort()
                end("stopped", null, "\nStopped.")
            }

            const companions = COMPANION_EXTENSIONS[langId] || []
            const codes = projectFiles
                .filter((f) => companions.includes(extensionOf(f.path)))
                .map((f) => ({ file: f.path.split("/").pop() || f.path, code: f.content }))

            append("system", `${lang.label} (${lang.version})\n`)
            let gotAnything = false
            try {
                const result = await runOnWandbox({
                    compiler: lang.compiler,
                    code: langId === "java" ? prepareJava(mainContent) : mainContent,
                    codes,
                    stdin: input,
                    signal: controller.signal,
                    onOutput: (stream, text) => {
                        gotAnything = true
                        if (ended) return
                        append(stream === "stdout" || stream === "compile-out" ? "stdout" : "stderr", text)
                        if (outputSize.current > MAX_OUTPUT_CHARS) {
                            controller.abort()
                            end("stopped", null, "\nStopped: the program printed too much output.")
                        }
                    },
                })
                if (ended) return
                if (result.compileFailed) {
                    end(
                        "error",
                        result.exitCode ?? 1,
                        "\nThe program didn't compile. Fix the errors above and press Run again.",
                    )
                    return
                }
                end(
                    result.exitCode === 0 ? "success" : "error",
                    result.exitCode,
                    result.signal ? `\nThe program was stopped (${result.signal}).` : undefined,
                )
            } catch (error) {
                if (ended) return
                if (error instanceof WandboxUnreachable && !gotAnything) {
                    // Blocked network or browser: let the server try.
                    clearTimeout(timer)
                    directBroken.current = true
                    stopCurrent.current = null
                    append("system", "Couldn't reach the code runner from your browser. Trying through the server...\n")
                    return runOnServer(projectFiles, mainName, mainContent, langId, startedAt)
                }
                if (timedOut) {
                    end(
                        "stopped",
                        null,
                        `\nStopped after ${REMOTE_TIME_LIMIT_MS / 1000} seconds. The program may have an endless loop, or the code runner is slow right now.`,
                    )
                    return
                }
                end("error", null, `\n${(error as Error)?.message || "Running the code failed."}\n`)
            }
        },
        [append, finish, input, runOnServer, serverLanguages],
    )

    const runCode = useCallback(() => {
        if (stopCurrent.current) return
        setIsConsoleOpen(true)
        pendingChunks.current = []
        outputSize.current = 0
        setExitCode(null)
        setDurationMs(null)

        if (!activeFile) {
            setOutput([{ stream: "system", text: "Open a file to run it." }])
            setStatus("idle")
            return
        }
        const content = activeFile.content || ""
        const runTarget = getRunTarget(activeFile.name, content, serverLanguages)
        if (!runTarget) {
            setOutput([
                {
                    stream: "system",
                    text: `"${activeFile.name}" isn't a program that can be run. Open a file such as main.py, index.js, main.cpp or Main.java.`,
                },
            ])
            setStatus("error")
            return
        }

        setOutput([])
        setStatus("running")
        const startedAt = Date.now()
        const projectFiles = flattenFiles(fileStructure)
        const mainPath = projectFiles.find((f) => f.id === activeFile.id)?.path || activeFile.name
        // Use the editor's latest text for the file being run.
        const files = projectFiles.map((f) => (f.id === activeFile.id ? { ...f, content } : f))
        if (!files.some((f) => f.id === activeFile.id)) {
            files.push({ id: activeFile.id, path: mainPath, content })
        }

        if (runTarget.where === "browser" && runTarget.id === "python") {
            let total = 0
            const pyFiles = files
                .filter((f) => {
                    total += f.content.length
                    return f.path === mainPath || total < MAX_PROJECT_CHARS
                })
                .map((f) => ({ path: f.path, content: f.content }))
            runInBrowser("python", { type: "run", main: mainPath, files: pyFiles, stdin: input }, startedAt)
        } else if (runTarget.where === "browser") {
            runInBrowser("javascript", { type: "run", code: content, stdin: input }, startedAt)
        } else {
            runRemote(files, activeFile.name, content, runTarget.id, startedAt)
        }
    }, [activeFile, append, fileStructure, input, runInBrowser, runRemote, serverLanguages])

    const stopRun = useCallback(() => {
        stopCurrent.current?.()
    }, [])

    const clearOutput = useCallback(() => {
        if (stopCurrent.current) return
        pendingChunks.current = []
        outputSize.current = 0
        setOutput([])
        setStatus("idle")
        setExitCode(null)
        setDurationMs(null)
    }, [])

    const outputText = useMemo(() => output.map((c) => c.text).join(""), [output])

    return (
        <RunCodeContext.Provider
            value={{
                input,
                setInput,
                output,
                outputText,
                status,
                isRunning: status === "running",
                exitCode,
                durationMs,
                target,
                serverLanguages,
                runCode,
                stopRun,
                clearOutput,
                isConsoleOpen,
                setIsConsoleOpen,
            }}
        >
            {children}
        </RunCodeContext.Provider>
    )
}

export { RunCodeContextProvider }
export default RunCodeContext
