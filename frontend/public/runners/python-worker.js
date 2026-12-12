/* Runs Python in the browser with Pyodide (CPython compiled to WebAssembly).
 * It runs in a module Web Worker (Pyodide refuses classic workers), so a slow or endless program never freezes the page;
 * the page stops it by ending the worker.
 *
 * Messages in:  { type: "preload" }
 *               { type: "run", main: "main.py", files: [{ path, content }], stdin }
 * Messages out: { type: "status", text }        loading/progress notes
 *               { type: "started" }             the program itself starts now
 *               { type: "stdout" | "stderr", text }
 *               { type: "stdin-echo", text }    an input line the program read
 *               { type: "done", exitCode }
 *               { type: "fatal", message }      Python couldn't start
 */

const PYODIDE_VERSION = "314.0.8"
const PYODIDE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`
const PROJECT_DIR = "/home/pyodide/project"

// Import names whose pip package has another name.
const PIP_NAMES = { bs4: "beautifulsoup4", yaml: "pyyaml", sklearn: "scikit-learn", PIL: "pillow", cv2: "opencv-python" }

const post = (msg) => self.postMessage(msg)

let pyodidePromise = null

const loadPython = () => {
    if (!pyodidePromise) {
        pyodidePromise = (async () => {
            // Pyodide only runs in module workers, so the page starts this file
            // with { type: "module" } and Pyodide is loaded with import().
            const { loadPyodide } = await import(`${PYODIDE_URL}pyodide.mjs`)
            const py = await loadPyodide({ indexURL: PYODIDE_URL })
            py.runPython(HARNESS)
            return py
        })()
        pyodidePromise.catch(() => {
            pyodidePromise = null
        })
    }
    return pyodidePromise
}

// Runs the user's program as __main__, with real exit codes, input() that shows
// what it read, and tracebacks without the runner's own lines.
const HARNESS = `
import builtins, os, sys, traceback

_real_input = builtins.input

def __lch_input(prompt=""):
    try:
        line = _real_input(prompt)
    except EOFError:
        raise EOFError(
            "EOF when reading a line. Your program asked for more input than the Input box has. "
            "Type each answer on its own line in the Input box, then press Run again."
        ) from None
    __lch_echo(line + "\\n")
    return line

def __lch_run(main_path, local_modules):
    for name in local_modules:
        sys.modules.pop(name, None)
    os.chdir(os.path.dirname(main_path) or "/")
    for p in (os.path.dirname(main_path), "${PROJECT_DIR}"):
        if p in sys.path:
            sys.path.remove(p)
        sys.path.insert(0, p)
    builtins.input = __lch_input
    ns = {"__name__": "__main__", "__file__": main_path, "__builtins__": builtins}
    try:
        with open(main_path, encoding="utf-8") as f:
            source = f.read()
        exec(compile(source, os.path.basename(main_path), "exec"), ns)
        code = 0
    except SystemExit as e:
        if e.code is None:
            code = 0
        elif isinstance(e.code, int):
            code = e.code
        else:
            print(e.code, file=sys.stderr)
            code = 1
    except BaseException as e:
        tb = e.__traceback__.tb_next if e.__traceback__ else None
        lines = traceback.format_exception(type(e), e, tb)
        sys.stderr.write("".join(l for l in lines if not l.startswith('  File "<exec>"')))
        code = 1
    finally:
        builtins.input = _real_input
        sys.stdout.flush()
        sys.stderr.flush()
    return code
`

const writeFiles = (py, files) => {
    for (const file of files) {
        const fullPath = `${PROJECT_DIR}/${file.path}`
        const dir = fullPath.slice(0, fullPath.lastIndexOf("/"))
        py.FS.mkdirTree(dir)
        py.FS.writeFile(fullPath, file.content ?? "", { encoding: "utf8" })
    }
}

const moduleNames = (files) =>
    files
        .filter((f) => f.path.endsWith(".py"))
        .map((f) => f.path.slice(0, -3).split("/").pop())

// Loads packages the program imports: Pyodide's own builds first (numpy, pandas,
// matplotlib, ...), then pure-Python packages from PyPI through micropip.
const loadImports = async (py, code, localModules) => {
    await py.loadPackagesFromImports(code, {
        messageCallback: (m) => post({ type: "status", text: m }),
        errorCallback: (m) => post({ type: "status", text: m }),
    })
    const imports = py.pyimport("pyodide.code").find_imports(code).toJs()
    const missing = []
    for (const name of imports) {
        if (localModules.includes(name)) continue
        const found = py.runPython(`import importlib.util as u; u.find_spec(${JSON.stringify(name)}) is not None`)
        if (!found) missing.push(name)
    }
    if (missing.length === 0) return
    await py.loadPackage("micropip", { messageCallback: () => {} })
    const micropip = py.pyimport("micropip")
    for (const name of missing) {
        const pipName = PIP_NAMES[name] || name
        post({ type: "status", text: `Installing ${pipName} from PyPI...` })
        try {
            await micropip.install(pipName)
        } catch (err) {
            post({
                type: "status",
                text: `Couldn't install "${pipName}" in the browser (it may need code that only runs on a real computer).`,
            })
        }
    }
}

const run = async ({ main, files, stdin }) => {
    let py
    try {
        if (!pyodidePromise) post({ type: "status", text: "Starting Python (the first run takes a few seconds)..." })
        py = await loadPython()
    } catch (err) {
        post({
            type: "fatal",
            message:
                "Python couldn't start in this browser. Check your internet connection and try again." +
                (err && err.message ? `\n(${err.message})` : ""),
        })
        return
    }

    const decoder = new TextDecoder()
    const writer = (type) => ({
        isatty: true,
        write: (bytes) => {
            post({ type, text: decoder.decode(bytes, { stream: true }) })
            return bytes.length
        },
    })
    py.setStdout(writer("stdout"))
    py.setStderr(writer("stderr"))

    const input = new TextEncoder().encode(stdin || "")
    let offset = 0
    py.setStdin({
        read: (buffer) => {
            const n = Math.min(buffer.length, input.length - offset)
            buffer.set(input.subarray(offset, offset + n))
            offset += n
            return n
        },
    })
    py.globals.set("__lch_echo", (text) => post({ type: "stdin-echo", text }))

    try {
        writeFiles(py, files)
        const mainFile = files.find((f) => f.path === main)
        const localModules = moduleNames(files)
        await loadImports(py, mainFile ? mainFile.content : "", localModules)
        const runner = py.globals.get("__lch_run")
        post({ type: "started" })
        const exitCode = runner(`${PROJECT_DIR}/${main}`, py.toPy(localModules))
        runner.destroy()
        post({ type: "done", exitCode })
    } catch (err) {
        post({ type: "stderr", text: `${err && err.message ? err.message : err}\n` })
        post({ type: "done", exitCode: 1 })
    }
}

self.onmessage = (event) => {
    const msg = event.data || {}
    if (msg.type === "preload") {
        loadPython().catch(() => {})
    } else if (msg.type === "run") {
        run(msg)
    }
}
