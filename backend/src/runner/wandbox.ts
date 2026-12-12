// Runs code on Wandbox (https://wandbox.org), a free compiler service that needs
// no account or API key. Docs: https://github.com/melpon/wandbox (kennel2/API.rst).

import { ServerLanguage, SERVER_LANGUAGES, extensionOf } from "./languages"
import { fetchJson } from "./http"
import { RunRequest, RunResult, RunnerError, RuntimeInfo, StepResult } from "./types"

export interface WandboxCompiler {
    name: string
    version: string
    language: string
    "display-name"?: string
}

const SERVICE = "The code runner (Wandbox)"
const LIST_CACHE_MS = 6 * 60 * 60 * 1000

let cachedList: WandboxCompiler[] | null = null
let cachedAt = 0

const baseUrl = () => (process.env.WANDBOX_URL || "https://wandbox.org").replace(/\/+$/, "")

// For tests.
export const clearWandboxCache = () => {
    cachedList = null
    cachedAt = 0
}

export const getCompilers = async (): Promise<WandboxCompiler[]> => {
    if (cachedList && Date.now() - cachedAt < LIST_CACHE_MS) return cachedList
    try {
        const list = await fetchJson(`${baseUrl()}/api/list.json`, {}, 20000, SERVICE)
        if (!Array.isArray(list)) throw new RunnerError(`${SERVICE} sent an unexpected compiler list.`)
        cachedList = list
        cachedAt = Date.now()
        return list
    } catch (err) {
        // Keep using an older list rather than failing.
        if (cachedList) return cachedList
        throw err
    }
}

// Compares version strings like "13.2.0" and "9.4.0" by their numbers.
const compareVersions = (a: string, b: string): number => {
    const pa = a.match(/\d+/g)?.map(Number) || []
    const pb = b.match(/\d+/g)?.map(Number) || []
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const diff = (pa[i] ?? -1) - (pb[i] ?? -1)
        if (diff !== 0) return diff
    }
    return 0
}

const UNSTABLE = /head|dev|nightly|snapshot|alpha|beta|rc\d*$/i

// The newest stable compiler Wandbox has for a language.
export const pickCompiler = (
    compilers: WandboxCompiler[],
    lang: ServerLanguage,
): WandboxCompiler | undefined => {
    const names = lang.wandbox.map((n) => n.toLowerCase())
    const matching = compilers.filter((c) => names.includes(String(c.language).toLowerCase()))
    const stable = matching.filter((c) => !UNSTABLE.test(c.name) && !UNSTABLE.test(c.version))
    const pool = stable.length > 0 ? stable : matching
    return [...pool].sort((a, b) => compareVersions(b.version, a.version))[0]
}

export const listWandboxRuntimes = async (): Promise<RuntimeInfo[]> => {
    const compilers = await getCompilers()
    const runtimes: RuntimeInfo[] = []
    for (const lang of SERVER_LANGUAGES) {
        const compiler = pickCompiler(compilers, lang)
        if (compiler) {
            runtimes.push({
                id: lang.id,
                label: lang.label,
                extensions: lang.extensions,
                version: compiler["display-name"]
                    ? `${compiler["display-name"]} ${compiler.version}`
                    : compiler.version,
            })
        }
    }
    return runtimes
}

// Wandbox compiles Java as prog.java, where a top-level "public class Main" is
// a compile error. Dropping "public" from top-level classes keeps the program the same.
export const prepareJava = (code: string): string =>
    code.replace(/^public\s+((?:final\s+|abstract\s+)?(?:class|interface|enum|record)\s)/gm, "$1")

const toNumberOrNull = (value: unknown): number | null => {
    if (value === undefined || value === null || value === "") return null
    const n = Number(value)
    return Number.isFinite(n) ? n : null
}

export const runOnWandbox = async (lang: ServerLanguage, request: RunRequest): Promise<RunResult> => {
    const compilers = await getCompilers()
    const compiler = pickCompiler(compilers, lang)
    if (!compiler) {
        throw new RunnerError(`${lang.label} isn't available on the code runner right now.`, 400)
    }

    const code = lang.id === "java" ? prepareJava(request.main.content) : request.main.content
    const companions = (lang.companionExtensions || []).length
        ? request.files.filter(
              (f) => f.name !== request.main.name && lang.companionExtensions!.includes(extensionOf(f.name)),
          )
        : []

    const body: Record<string, unknown> = {
        compiler: compiler.name,
        code,
        stdin: request.stdin,
        save: false,
    }
    if (companions.length > 0) {
        body.codes = companions.map((f) => ({ file: f.name, code: f.content }))
    }

    const data = await fetchJson(
        `${baseUrl()}/api/compile.json`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        },
        45000,
        SERVICE,
    )

    const status = toNumberOrNull(data.status)
    const signal = data.signal ? String(data.signal) : null
    const compileOut = String(data.compiler_output || "")
    const compileErr = String(data.compiler_error || "")
    const programOut = String(data.program_output || "")
    const programErr = String(data.program_error || "")

    // If the program produced nothing and the compiler complained, the compile failed.
    const compileFailed = !programOut && !programErr && !!compileErr && status !== 0

    const result: RunResult = {
        language: lang.label,
        version: compiler["display-name"] ? `${compiler["display-name"]} ${compiler.version}` : compiler.version,
        provider: "wandbox",
    }
    if (compileOut || compileErr || compileFailed) {
        const compileStep: StepResult = {
            stdout: compileOut,
            stderr: compileErr,
            exitCode: compileFailed ? status : 0,
            signal: null,
        }
        result.compile = compileStep
    }
    if (!compileFailed) {
        result.run = { stdout: programOut, stderr: programErr, exitCode: status, signal }
    }
    return result
}
