import { findLanguage } from "./languages"
import { listPistonRuntimes, pistonConfigured, runOnPiston } from "./piston"
import { RunRequest, RunResult, RunnerError, RuntimeInfo, SourceFile } from "./types"
import { listWandboxRuntimes, runOnWandbox } from "./wandbox"

export { RunnerError } from "./types"

export const LIMITS = {
    codeBytes: 200 * 1024,
    stdinBytes: 64 * 1024,
    files: 20,
    totalBytes: 500 * 1024,
    // Output longer than this is cut, so the browser stays responsive.
    outputChars: 100 * 1024,
}

const isFile = (value: any): value is SourceFile =>
    value && typeof value.name === "string" && typeof value.content === "string" && value.name.length <= 200

// Checks the request body from the browser and turns it into a RunRequest.
export const parseRunBody = (body: any): { languageHint: string; request: RunRequest } => {
    if (!body || typeof body !== "object") throw new RunnerError("Nothing to run.", 400)
    const main = body.main
    if (!isFile(main)) throw new RunnerError("The file to run is missing.", 400)
    if (Buffer.byteLength(main.content) > LIMITS.codeBytes) {
        throw new RunnerError("This file is too large to run (the limit is 200 KB).", 400)
    }
    const stdin = typeof body.stdin === "string" ? body.stdin : ""
    if (Buffer.byteLength(stdin) > LIMITS.stdinBytes) {
        throw new RunnerError("The input is too large (the limit is 64 KB).", 400)
    }
    const files: SourceFile[] = Array.isArray(body.files) ? body.files.filter(isFile).slice(0, LIMITS.files) : []
    const total = files.reduce((sum, f) => sum + Buffer.byteLength(f.content), Buffer.byteLength(main.content))
    if (total > LIMITS.totalBytes) throw new RunnerError("These files are too large to run together.", 400)

    const languageHint = typeof body.language === "string" && body.language ? body.language : main.name
    return { languageHint, request: { main, files, stdin } }
}

const cut = (text: string) =>
    text.length > LIMITS.outputChars
        ? `${text.slice(0, LIMITS.outputChars)}\n\n[Output cut: it was longer than ${LIMITS.outputChars / 1024} KB]`
        : text

const trimResult = (result: RunResult): RunResult => {
    for (const step of [result.compile, result.run]) {
        if (step) {
            step.stdout = cut(step.stdout)
            step.stderr = cut(step.stderr)
        }
    }
    return result
}

export const runCode = async (languageHint: string, request: RunRequest): Promise<RunResult> => {
    const lang = findLanguage(languageHint)
    if (!lang) {
        throw new RunnerError(
            `Files ending in ".${languageHint.split(".").pop()}" can't be run. Try a file such as main.py, main.cpp or Main.java.`,
            400,
        )
    }
    const result = pistonConfigured() ? await runOnPiston(lang, request) : await runOnWandbox(lang, request)
    return trimResult(result)
}

export const listRuntimes = async (): Promise<{ provider: string; languages: RuntimeInfo[] }> =>
    pistonConfigured()
        ? { provider: "piston", languages: await listPistonRuntimes() }
        : { provider: "wandbox", languages: await listWandboxRuntimes() }

// A small per-user limit, so one person (or a loop) can't flood the free runner.
export const createRateLimiter = (maxRuns: number, windowMs: number) => {
    const history = new Map<string, number[]>()
    return (key: string, now = Date.now()): boolean => {
        const recent = (history.get(key) || []).filter((t) => now - t < windowMs)
        if (recent.length >= maxRuns) {
            history.set(key, recent)
            return false
        }
        recent.push(now)
        history.set(key, recent)
        return true
    }
}
