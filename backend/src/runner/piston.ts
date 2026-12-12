// Optional: runs code on a Piston server you host yourself
// (https://github.com/engineer-man/piston). Turned on by setting PISTON_URL,
// for example PISTON_URL=https://my-piston.example.com/api/v2
// If your server needs a key, set PISTON_TOKEN; it is sent as the Authorization header.

import { ServerLanguage, SERVER_LANGUAGES } from "./languages"
import { fetchJson } from "./http"
import { RunRequest, RunResult, RunnerError, RuntimeInfo } from "./types"

interface PistonRuntime {
    language: string
    version: string
    aliases?: string[]
}

const SERVICE = "The code runner (Piston)"

export const pistonConfigured = () => !!process.env.PISTON_URL

const baseUrl = () => (process.env.PISTON_URL || "").replace(/\/+$/, "")

const headers = (): Record<string, string> => {
    const h: Record<string, string> = { "Content-Type": "application/json" }
    if (process.env.PISTON_TOKEN) h.Authorization = process.env.PISTON_TOKEN
    return h
}

const findRuntime = (runtimes: PistonRuntime[], lang: ServerLanguage) =>
    runtimes.find(
        (r) => r.language === lang.piston || (r.aliases || []).includes(lang.piston),
    )

export const listPistonRuntimes = async (): Promise<RuntimeInfo[]> => {
    const runtimes: PistonRuntime[] = await fetchJson(`${baseUrl()}/runtimes`, { headers: headers() }, 20000, SERVICE)
    const out: RuntimeInfo[] = []
    for (const lang of SERVER_LANGUAGES) {
        const runtime = findRuntime(runtimes, lang)
        if (runtime) out.push({ id: lang.id, label: lang.label, extensions: lang.extensions, version: runtime.version })
    }
    return out
}

export const runOnPiston = async (lang: ServerLanguage, request: RunRequest): Promise<RunResult> => {
    const others = request.files.filter((f) => f.name !== request.main.name)
    const data = await fetchJson(
        `${baseUrl()}/execute`,
        {
            method: "POST",
            headers: headers(),
            body: JSON.stringify({
                language: lang.piston,
                version: "*",
                files: [request.main, ...others].map((f) => ({ name: f.name, content: f.content })),
                stdin: request.stdin,
                run_timeout: 10000,
            }),
        },
        45000,
        SERVICE,
    )
    if (!data || !data.run) {
        throw new RunnerError(data?.message ? `${SERVICE}: ${data.message}` : `${SERVICE} sent an unexpected answer.`)
    }

    const result: RunResult = { language: lang.label, version: String(data.version || ""), provider: "piston" }
    const compileFailed = !!data.compile && data.compile.code !== 0 && data.compile.code !== null
    if (data.compile && (data.compile.stdout || data.compile.stderr || compileFailed)) {
        result.compile = {
            stdout: String(data.compile.stdout || ""),
            stderr: String(data.compile.stderr || ""),
            exitCode: data.compile.code ?? null,
            signal: data.compile.signal ?? null,
        }
    }
    if (!compileFailed) {
        result.run = {
            stdout: String(data.run.stdout || ""),
            stderr: String(data.run.stderr || ""),
            exitCode: data.run.code ?? null,
            signal: data.run.signal ?? null,
        }
    }
    return result
}
