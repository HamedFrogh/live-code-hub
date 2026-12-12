// Runs code on Wandbox (https://wandbox.org), a free compiler service that needs
// no account or key, straight from the browser. Going direct skips the backend,
// so a sleeping Render server never slows a run down, and output streams in as
// the program prints it. The backend's /api/run stays as a fallback.

import { ServerLanguage } from "@/types/run"

const WANDBOX_URL = "https://wandbox.org"
const LIST_CACHE_KEY = "wandbox-compilers-v1"
const LIST_CACHE_MS = 6 * 60 * 60 * 1000

interface WandboxLanguage {
    id: string
    label: string
    extensions: string[]
    // Names this language has in Wandbox's compiler list.
    wandbox: string[]
    // Compiler family to use when Wandbox has it (gcc, so <bits/stdc++.h> works).
    prefer?: string
}

export interface WandboxCompiler {
    name: string
    version: string
    language: string
    "display-name"?: string
}

export const WANDBOX_LANGUAGES: WandboxLanguage[] = [
    { id: "c", label: "C", extensions: ["c"], wandbox: ["C"], prefer: "gcc" },
    { id: "cpp", label: "C++", extensions: ["cpp", "cc", "cxx", "c++"], wandbox: ["C++"], prefer: "gcc" },
    { id: "java", label: "Java", extensions: ["java"], wandbox: ["Java"] },
    { id: "csharp", label: "C#", extensions: ["cs"], wandbox: ["C#"] },
    { id: "go", label: "Go", extensions: ["go"], wandbox: ["Go"] },
    { id: "rust", label: "Rust", extensions: ["rs"], wandbox: ["Rust"] },
    { id: "kotlin", label: "Kotlin", extensions: ["kt"], wandbox: ["Kotlin"] },
    { id: "swift", label: "Swift", extensions: ["swift"], wandbox: ["Swift"] },
    { id: "typescript", label: "TypeScript", extensions: ["ts"], wandbox: ["TypeScript"] },
    { id: "javascript", label: "JavaScript (Node)", extensions: ["js", "mjs", "cjs"], wandbox: ["JavaScript"] },
    { id: "python", label: "Python", extensions: ["py"], wandbox: ["Python"] },
    { id: "ruby", label: "Ruby", extensions: ["rb"], wandbox: ["Ruby"] },
    { id: "php", label: "PHP", extensions: ["php"], wandbox: ["PHP"] },
    { id: "bash", label: "Bash", extensions: ["sh", "bash"], wandbox: ["Bash script", "Bash"] },
    { id: "lua", label: "Lua", extensions: ["lua"], wandbox: ["Lua"] },
    { id: "perl", label: "Perl", extensions: ["pl"], wandbox: ["Perl"] },
    { id: "haskell", label: "Haskell", extensions: ["hs"], wandbox: ["Haskell"] },
    { id: "scala", label: "Scala", extensions: ["scala"], wandbox: ["Scala"] },
    { id: "r", label: "R", extensions: ["r"], wandbox: ["R"] },
    { id: "julia", label: "Julia", extensions: ["jl"], wandbox: ["Julia"] },
    { id: "elixir", label: "Elixir", extensions: ["ex", "exs"], wandbox: ["Elixir"] },
    { id: "ocaml", label: "OCaml", extensions: ["ml"], wandbox: ["OCaml"] },
    { id: "zig", label: "Zig", extensions: ["zig"], wandbox: ["Zig"] },
    { id: "pascal", label: "Pascal", extensions: ["pas"], wandbox: ["Pascal"] },
    { id: "groovy", label: "Groovy", extensions: ["groovy"], wandbox: ["Groovy"] },
    { id: "sql", label: "SQL (SQLite)", extensions: ["sql"], wandbox: ["SQL"] },
]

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
    lang: WandboxLanguage,
): WandboxCompiler | undefined => {
    const names = lang.wandbox.map((n) => n.toLowerCase())
    const matching = compilers.filter((c) => names.includes(String(c.language).toLowerCase()))
    const stable = matching.filter((c) => !UNSTABLE.test(c.name) && !UNSTABLE.test(c.version))
    const preferred = lang.prefer ? stable.filter((c) => c.name.startsWith(`${lang.prefer}-`)) : []
    const pool = preferred.length > 0 ? preferred : stable.length > 0 ? stable : matching
    return [...pool].sort((a, b) => compareVersions(b.version, a.version))[0]
}

const versionLabel = (c: WandboxCompiler) =>
    c["display-name"] ? `${c["display-name"]} ${c.version}` : c.version

export const languagesFromCompilers = (compilers: WandboxCompiler[]): ServerLanguage[] =>
    WANDBOX_LANGUAGES.flatMap((lang) => {
        const compiler = pickCompiler(compilers, lang)
        return compiler
            ? [{ id: lang.id, label: lang.label, extensions: lang.extensions, version: versionLabel(compiler), compiler: compiler.name }]
            : []
    })

const readCachedList = (): WandboxCompiler[] | null => {
    try {
        const raw = localStorage.getItem(LIST_CACHE_KEY)
        if (!raw) return null
        const { at, list } = JSON.parse(raw)
        return Array.isArray(list) && Date.now() - at < LIST_CACHE_MS ? list : null
    } catch {
        return null
    }
}

// Wandbox's compiler list, kept for a few hours so later visits start instantly.
export const loadWandboxLanguages = async (): Promise<ServerLanguage[]> => {
    const cached = readCachedList()
    if (cached) return languagesFromCompilers(cached)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15000)
    try {
        const res = await fetch(`${WANDBOX_URL}/api/list.json`, { signal: controller.signal })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const list = await res.json()
        if (!Array.isArray(list)) throw new Error("unexpected compiler list")
        // Keep only the fields we use; the full list is large.
        const slim: WandboxCompiler[] = list.map((c: WandboxCompiler) => ({
            name: c.name,
            version: c.version,
            language: c.language,
            "display-name": c["display-name"],
        }))
        try {
            localStorage.setItem(LIST_CACHE_KEY, JSON.stringify({ at: Date.now(), list: slim }))
        } catch {
            // Storage full or blocked: the list just isn't cached.
        }
        return languagesFromCompilers(slim)
    } finally {
        clearTimeout(timer)
    }
}

// Wandbox compiles Java as prog.java, where a top-level "public class Main" is
// a compile error. Dropping "public" from top-level classes keeps the program the same.
export const prepareJava = (code: string): string =>
    code.replace(/^public\s+((?:final\s+|abstract\s+)?(?:class|interface|enum|record)\s)/gm, "$1")

export type WandboxStream = "compile-out" | "compile-err" | "stdout" | "stderr"

export interface WandboxRunResult {
    exitCode: number | null
    signal: string | null
    compileFailed: boolean
}

// Thrown when the browser couldn't reach Wandbox at all, so the caller can try the server.
export class WandboxUnreachable extends Error {}

const STREAM_OF: Record<string, WandboxStream> = {
    CompilerMessageS: "compile-out",
    CompilerMessageE: "compile-err",
    StdOut: "stdout",
    StdErr: "stderr",
}

// Runs code with Wandbox's streaming API (compile.ndjson): every line of the
// answer is one JSON event such as {"type":"StdOut","data":"hello\n"}.
export const runOnWandbox = async (options: {
    compiler: string
    code: string
    codes?: { file: string; code: string }[]
    stdin: string
    signal: AbortSignal
    onOutput: (stream: WandboxStream, text: string) => void
}): Promise<WandboxRunResult> => {
    const body: Record<string, unknown> = {
        compiler: options.compiler,
        code: options.code,
        stdin: options.stdin,
        save: false,
    }
    if (options.codes && options.codes.length > 0) body.codes = options.codes

    let res: Response
    try {
        res = await fetch(`${WANDBOX_URL}/api/compile.ndjson`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal: options.signal,
        })
    } catch (err) {
        if ((err as Error)?.name === "AbortError") throw err
        throw new WandboxUnreachable((err as Error)?.message || "network error")
    }
    if (!res.ok) {
        const text = await res.text().catch(() => "")
        throw new Error(
            res.status === 429 || res.status >= 500
                ? `The code runner (Wandbox) is busy right now (HTTP ${res.status}). Please try again in a minute.`
                : `The code runner (Wandbox) refused the request (HTTP ${res.status}): ${text.slice(0, 300)}`,
        )
    }

    let exitCode: number | null = null
    let signal: string | null = null
    let sawProgramOutput = false
    let sawCompileError = false

    const handle = (line: string) => {
        if (!line.trim()) return
        let event: { type?: string; data?: string }
        try {
            event = JSON.parse(line)
        } catch {
            return
        }
        const data = String(event.data ?? "")
        const stream = event.type ? STREAM_OF[event.type] : undefined
        if (stream) {
            if (stream === "stdout" || stream === "stderr") sawProgramOutput = true
            if (stream === "compile-err") sawCompileError = true
            options.onOutput(stream, data)
        } else if (event.type === "ExitCode") {
            const n = Number(data)
            exitCode = Number.isFinite(n) ? n : null
        } else if (event.type === "Signal") {
            signal = data || null
        }
    }

    const decoder = new TextDecoder()
    if (res.body && typeof res.body.getReader === "function") {
        const reader = res.body.getReader()
        let buffer = ""
        for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            buffer += decoder.decode(value, { stream: true })
            const lines = buffer.split("\n")
            buffer = lines.pop() || ""
            lines.forEach(handle)
        }
        buffer += decoder.decode()
        handle(buffer)
    } else {
        ;(await res.text()).split("\n").forEach(handle)
    }

    const compileFailed = !sawProgramOutput && sawCompileError && exitCode !== 0
    return { exitCode, signal, compileFailed }
}
