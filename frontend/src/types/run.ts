type OutputStream = "stdout" | "stderr" | "stdin" | "system"

interface OutputChunk {
    stream: OutputStream
    text: string
}

type RunStatus = "idle" | "running" | "success" | "error" | "stopped"

// Where and how the active file will run.
interface RunTarget {
    id: string
    label: string
    where: "browser" | "server"
    version?: string
}

interface ServerLanguage {
    id: string
    label: string
    extensions: string[]
    version: string
    // Wandbox compiler name, when the browser can call Wandbox directly.
    compiler?: string
}

interface RunContext {
    input: string
    setInput: (input: string) => void
    output: OutputChunk[]
    outputText: string
    status: RunStatus
    isRunning: boolean
    exitCode: number | null
    durationMs: number | null
    target: RunTarget | null
    serverLanguages: ServerLanguage[]
    runCode: () => void
    stopRun: () => void
    clearOutput: () => void
    isConsoleOpen: boolean
    setIsConsoleOpen: (open: boolean) => void
}

export { OutputChunk, OutputStream, RunContext, RunStatus, RunTarget, ServerLanguage }
