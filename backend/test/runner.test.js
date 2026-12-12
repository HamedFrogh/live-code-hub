// Tests for the code runner. They use the compiled files in dist/ and a fake
// fetch, so they need no network and no database. Run with: npm test
const test = require("node:test")
const assert = require("node:assert/strict")

const runner = require("../dist/runner")
const wandbox = require("../dist/runner/wandbox")
const { findLanguage } = require("../dist/runner/languages")

const COMPILERS = [
    { name: "gcc-head", version: "16.0.0", language: "C++", "display-name": "gcc" },
    { name: "gcc-14.2.0", version: "14.2.0", language: "C++", "display-name": "gcc" },
    { name: "gcc-9.4.0", version: "9.4.0", language: "C++", "display-name": "gcc" },
    { name: "gcc-14.2.0-c", version: "14.2.0", language: "C", "display-name": "gcc" },
    { name: "openjdk-jdk-22+36", version: "jdk-22+36", language: "Java", "display-name": "OpenJDK" },
    { name: "cpython-3.12.7", version: "3.12.7", language: "Python", "display-name": "CPython" },
    { name: "go-1.23.2", version: "1.23.2", language: "Go", "display-name": "go" },
]

// Replaces global fetch; records requests and answers from the given handler.
const fakeFetch = (handler) => {
    const calls = []
    global.fetch = async (url, init = {}) => {
        calls.push({ url, init, body: init.body ? JSON.parse(init.body) : undefined })
        const { status = 200, body } = await handler(url, init)
        return {
            ok: status >= 200 && status < 300,
            status,
            text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
        }
    }
    return calls
}

// Turns a compile.json-style answer into the compile.ndjson lines Wandbox streams.
const toNdjson = (a) =>
    [
        { type: "Control", data: "Start" },
        a.compiler_output && { type: "CompilerMessageS", data: a.compiler_output },
        a.compiler_error && { type: "CompilerMessageE", data: a.compiler_error },
        a.program_output && { type: "StdOut", data: a.program_output },
        a.program_error && { type: "StdErr", data: a.program_error },
        a.signal && { type: "Signal", data: a.signal },
        a.status !== undefined && { type: "ExitCode", data: a.status },
        { type: "Control", data: "Finish" },
    ]
        .filter(Boolean)
        .map((e) => JSON.stringify(e))
        .join("\n") + "\n"

const wandboxHandler = (compileAnswer) => (url) =>
    url.endsWith("/api/list.json") ? { body: COMPILERS } : { body: toNdjson(compileAnswer) }

test.beforeEach(() => {
    wandbox.clearWandboxCache()
    delete process.env.PISTON_URL
})

test("finds languages by id and by file name", () => {
    assert.equal(findLanguage("main.cpp").id, "cpp")
    assert.equal(findLanguage("Main.JAVA").id, "java")
    assert.equal(findLanguage("script.sh").id, "bash")
    assert.equal(findLanguage("go").id, "go")
    assert.equal(findLanguage("notes.txt"), undefined)
})

test("picks the newest stable compiler", () => {
    const cpp = wandbox.pickCompiler(COMPILERS, findLanguage("cpp"))
    assert.equal(cpp.name, "gcc-14.2.0")
    assert.equal(wandbox.pickCompiler(COMPILERS, findLanguage("rust")), undefined)
})

test("removes public from top-level Java classes only", () => {
    const code = "import java.util.*;\npublic class Main {\n    public static void main(String[] a) {}\n}\npublic final class B {}\n"
    const out = wandbox.prepareJava(code)
    assert.match(out, /^class Main \{/m)
    assert.match(out, /^final class B/m)
    assert.match(out, /    public static void main/)
})

test("runs C++ with stdin and header files and returns output", async () => {
    const calls = fakeFetch(wandboxHandler({ status: "0", program_output: "Hello 42\n", compiler_error: "" }))
    const { languageHint, request } = runner.parseRunBody({
        main: { name: "main.cpp", content: '#include "util.h"\nint main(){}' },
        files: [
            { name: "util.h", content: "int f();" },
            { name: "notes.md", content: "# not sent" },
        ],
        stdin: "42\n",
    })
    const result = await runner.runCode(languageHint, request)
    assert.equal(result.language, "C++")
    assert.equal(result.provider, "wandbox")
    assert.deepEqual(result.run, { stdout: "Hello 42\n", stderr: "", exitCode: 0, signal: null })
    assert.equal(result.compile, undefined)

    const compileCall = calls.find((c) => c.url.endsWith("/api/compile.ndjson"))
    assert.equal(compileCall.body.compiler, "gcc-14.2.0")
    assert.equal(compileCall.body.stdin, "42\n")
    assert.deepEqual(compileCall.body.codes, [{ file: "util.h", code: "int f();" }])
})

test("reports a compile error without a run step", async () => {
    fakeFetch(wandboxHandler({ status: "1", compiler_error: "prog.cc:1: error: expected ';'\n" }))
    const { languageHint, request } = runner.parseRunBody({ main: { name: "a.cpp", content: "int main(){x}" } })
    const result = await runner.runCode(languageHint, request)
    assert.equal(result.run, undefined)
    assert.equal(result.compile.exitCode, 1)
    assert.match(result.compile.stderr, /expected ';'/)
})

test("keeps runtime errors and the exit code", async () => {
    fakeFetch(
        wandboxHandler({ status: "1", program_output: "before\n", program_error: "Exception in thread main\n" }),
    )
    const { languageHint, request } = runner.parseRunBody({
        main: { name: "Main.java", content: "public class Main { public static void main(String[] a){} }" },
    })
    const result = await runner.runCode(languageHint, request)
    assert.equal(result.run.exitCode, 1)
    assert.equal(result.run.stdout, "before\n")
    assert.match(result.run.stderr, /Exception/)
})

test("turns a busy runner into a clear error", async () => {
    fakeFetch((url) => (url.endsWith("/api/list.json") ? { body: COMPILERS } : { status: 503, body: "busy" }))
    const { languageHint, request } = runner.parseRunBody({ main: { name: "a.go", content: "package main" } })
    await assert.rejects(runner.runCode(languageHint, request), (err) => {
        assert.ok(err instanceof runner.RunnerError)
        assert.match(err.message, /busy/)
        return true
    })
})

test("rejects files it can't run and oversized input", () => {
    assert.throws(() => runner.parseRunBody({}), /missing/)
    assert.throws(
        () => runner.parseRunBody({ main: { name: "a.py", content: "x" }, stdin: "x".repeat(70 * 1024) }),
        /too large/,
    )
    return assert.rejects(
        runner.runCode("notes.txt", { main: { name: "notes.txt", content: "" }, files: [], stdin: "" }),
        /can't be run/,
    )
})

test("lists only languages Wandbox has", async () => {
    fakeFetch(wandboxHandler({}))
    const { provider, languages } = await runner.listRuntimes()
    assert.equal(provider, "wandbox")
    assert.deepEqual(
        languages.map((l) => l.id).sort(),
        ["c", "cpp", "go", "java", "python"],
    )
    assert.equal(languages.find((l) => l.id === "cpp").version, "gcc 14.2.0")
})

test("uses a self-hosted Piston server when PISTON_URL is set", async () => {
    process.env.PISTON_URL = "https://piston.example.com/api/v2/"
    const calls = fakeFetch(() => ({
        body: { language: "python", version: "3.12.0", run: { stdout: "hi\n", stderr: "", code: 0, signal: null } },
    }))
    const { languageHint, request } = runner.parseRunBody({ main: { name: "a.py", content: "print('hi')" } })
    const result = await runner.runCode(languageHint, request)
    assert.equal(result.provider, "piston")
    assert.equal(result.run.stdout, "hi\n")
    assert.equal(calls[0].url, "https://piston.example.com/api/v2/execute")
    assert.equal(calls[0].body.language, "python")
})

test("rate limiter allows a burst then blocks", () => {
    const allow = runner.createRateLimiter(2, 1000)
    assert.equal(allow("u", 0), true)
    assert.equal(allow("u", 10), true)
    assert.equal(allow("u", 20), false)
    assert.equal(allow("other", 20), true)
    assert.equal(allow("u", 1500), true)
})

test("joins streamed output split over many events", () => {
    const text = [
        { type: "Control", data: "Start" },
        { type: "StdOut", data: "a" },
        { type: "StdErr", data: "warn\n" },
        { type: "StdOut", data: "b\n" },
        { type: "ExitCode", data: "3" },
        { type: "Control", data: "Finish" },
    ]
        .map((e) => JSON.stringify(e))
        .join("\n")
    const answer = wandbox.parseNdjson(text)
    assert.equal(answer.program_output, "ab\n")
    assert.equal(answer.program_error, "warn\n")
    assert.equal(answer.status, "3")
    assert.throws(() => wandbox.parseNdjson("<html>oops</html>"), /couldn't be read/)
})
