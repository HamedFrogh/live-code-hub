export interface SourceFile {
    name: string
    content: string
}

export interface RunRequest {
    // The file the user pressed Run on.
    main: SourceFile
    // Other project files that may be needed (headers, modules).
    files: SourceFile[]
    stdin: string
}

export interface StepResult {
    stdout: string
    stderr: string
    exitCode: number | null
    signal: string | null
}

export interface RunResult {
    language: string
    version: string
    provider: string
    // Present when the language has a compile step and it printed something or failed.
    compile?: StepResult
    // Missing when the program didn't compile.
    run?: StepResult
}

export interface RuntimeInfo {
    id: string
    label: string
    extensions: string[]
    version: string
}

// Thrown for problems the user should see as they are, with an HTTP status.
export class RunnerError extends Error {
    status: number
    constructor(message: string, status = 502) {
        super(message)
        this.status = status
    }
}
