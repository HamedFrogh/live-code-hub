// The languages that run on the server (through Wandbox, or a self-hosted Piston).
// Python and JavaScript normally run in the browser instead; they are listed here
// so the server can still run them when the browser can't (for example a
// JavaScript file that needs Node modules).

export interface ServerLanguage {
    id: string
    label: string
    // File extensions, without the dot, in lower case.
    extensions: string[]
    // Names this language has in Wandbox's compiler list (matched case-insensitively).
    wandbox: string[]
    // Compiler family to use when Wandbox has it (gcc, so <bits/stdc++.h> works).
    prefer?: string
    // Name of the language in Piston.
    piston: string
    // Extra files sent along with the main file (for example C/C++ headers).
    companionExtensions?: string[]
}

export const SERVER_LANGUAGES: ServerLanguage[] = [
    { id: "c", label: "C", extensions: ["c"], wandbox: ["C"], prefer: "gcc", piston: "c", companionExtensions: ["h"] },
    {
        id: "cpp",
        label: "C++",
        extensions: ["cpp", "cc", "cxx", "c++"],
        wandbox: ["C++"],
        prefer: "gcc",
        piston: "c++",
        companionExtensions: ["h", "hpp", "hh", "hxx"],
    },
    { id: "java", label: "Java", extensions: ["java"], wandbox: ["Java"], piston: "java" },
    { id: "csharp", label: "C#", extensions: ["cs"], wandbox: ["C#"], piston: "csharp" },
    { id: "go", label: "Go", extensions: ["go"], wandbox: ["Go"], piston: "go" },
    { id: "rust", label: "Rust", extensions: ["rs"], wandbox: ["Rust"], piston: "rust" },
    { id: "kotlin", label: "Kotlin", extensions: ["kt"], wandbox: ["Kotlin"], piston: "kotlin" },
    { id: "swift", label: "Swift", extensions: ["swift"], wandbox: ["Swift"], piston: "swift" },
    { id: "typescript", label: "TypeScript", extensions: ["ts"], wandbox: ["TypeScript"], piston: "typescript" },
    { id: "javascript", label: "JavaScript (Node)", extensions: ["js", "mjs", "cjs"], wandbox: ["JavaScript"], piston: "javascript" },
    { id: "python", label: "Python", extensions: ["py"], wandbox: ["Python"], piston: "python" },
    { id: "ruby", label: "Ruby", extensions: ["rb"], wandbox: ["Ruby"], piston: "ruby" },
    { id: "php", label: "PHP", extensions: ["php"], wandbox: ["PHP"], piston: "php" },
    { id: "bash", label: "Bash", extensions: ["sh", "bash"], wandbox: ["Bash script", "Bash"], piston: "bash" },
    { id: "lua", label: "Lua", extensions: ["lua"], wandbox: ["Lua"], piston: "lua" },
    { id: "perl", label: "Perl", extensions: ["pl"], wandbox: ["Perl"], piston: "perl" },
    { id: "haskell", label: "Haskell", extensions: ["hs"], wandbox: ["Haskell"], piston: "haskell" },
    { id: "scala", label: "Scala", extensions: ["scala"], wandbox: ["Scala"], piston: "scala" },
    { id: "r", label: "R", extensions: ["r"], wandbox: ["R"], piston: "r" },
    { id: "julia", label: "Julia", extensions: ["jl"], wandbox: ["Julia"], piston: "julia" },
    { id: "elixir", label: "Elixir", extensions: ["ex", "exs"], wandbox: ["Elixir"], piston: "elixir" },
    { id: "ocaml", label: "OCaml", extensions: ["ml"], wandbox: ["OCaml"], piston: "ocaml" },
    { id: "zig", label: "Zig", extensions: ["zig"], wandbox: ["Zig"], piston: "zig" },
    { id: "pascal", label: "Pascal", extensions: ["pas"], wandbox: ["Pascal"], piston: "pascal" },
    { id: "groovy", label: "Groovy", extensions: ["groovy"], wandbox: ["Groovy"], piston: "groovy" },
    { id: "sql", label: "SQL (SQLite)", extensions: ["sql"], wandbox: ["SQL"], piston: "sqlite3" },
]

export const extensionOf = (fileName: string): string => {
    const dot = fileName.lastIndexOf(".")
    return dot === -1 ? "" : fileName.slice(dot + 1).toLowerCase()
}

export const findLanguage = (idOrFileName: string): ServerLanguage | undefined => {
    const value = idOrFileName.toLowerCase()
    return (
        SERVER_LANGUAGES.find((lang) => lang.id === value) ||
        SERVER_LANGUAGES.find((lang) => lang.extensions.includes(extensionOf(value)))
    )
}
