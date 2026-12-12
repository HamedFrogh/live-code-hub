import { RunTarget, ServerLanguage } from "@/types/run"

export const extensionOf = (fileName: string): string => {
    const dot = fileName.lastIndexOf(".")
    return dot === -1 ? "" : fileName.slice(dot + 1).toLowerCase()
}

// Modules the in-browser JavaScript runner provides.
const BROWSER_JS_MODULES = ["fs", "readline", "util", "process"]

// JavaScript that uses ES module imports or Node modules the browser runner
// doesn't have is sent to the server (real Node) instead.
export const jsNeedsNode = (code: string): boolean => {
    if (/^\s*import\s+[\w{*"'\s]/m.test(code) || /^\s*export\s/m.test(code)) return true
    const requires = code.matchAll(/\brequire\(\s*["']([^"']+)["']\s*\)/g)
    for (const match of requires) {
        const name = match[1].replace(/^node:/, "")
        if (!BROWSER_JS_MODULES.includes(name)) return true
    }
    return false
}

// Decides how a file runs: Python and plain JavaScript in the browser,
// everything else on the server.
export const getRunTarget = (
    fileName: string,
    code: string,
    serverLanguages: ServerLanguage[],
): RunTarget | null => {
    const ext = extensionOf(fileName)
    if (ext === "py") {
        return { id: "python", label: "Python", where: "browser", version: "Pyodide (CPython 3.14)" }
    }
    if (["js", "mjs", "cjs"].includes(ext) && !jsNeedsNode(code)) {
        return { id: "javascript", label: "JavaScript", where: "browser" }
    }
    const lang = serverLanguages.find((l) => l.extensions.includes(ext))
    if (lang) return { id: lang.id, label: lang.label, where: "server", version: lang.version }
    // The list of server languages may not have loaded yet; let the server decide.
    if (ext && !NOT_RUNNABLE.includes(ext)) {
        return { id: ext, label: ext.toUpperCase(), where: "server" }
    }
    return null
}

const NOT_RUNNABLE = ["txt", "md", "json", "csv", "html", "css", "xml", "yml", "yaml", "svg", "png", "jpg"]

// Extensions of files sent along with the main file to the server.
export const COMPANION_EXTENSIONS: Record<string, string[]> = {
    c: ["h"],
    cpp: ["h", "hpp", "hh", "hxx"],
}
