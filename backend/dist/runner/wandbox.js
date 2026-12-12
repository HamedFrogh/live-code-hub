"use strict";
// Runs code on Wandbox (https://wandbox.org), a free compiler service that needs
// no account or API key. Docs: https://github.com/melpon/wandbox (kennel2/API.rst).
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.runOnWandbox = exports.parseNdjson = exports.prepareJava = exports.listWandboxRuntimes = exports.pickCompiler = exports.getCompilers = exports.clearWandboxCache = void 0;
const languages_1 = require("./languages");
const http_1 = require("./http");
const types_1 = require("./types");
const SERVICE = "The code runner (Wandbox)";
const LIST_CACHE_MS = 6 * 60 * 60 * 1000;
let cachedList = null;
let cachedAt = 0;
const baseUrl = () => (process.env.WANDBOX_URL || "https://wandbox.org").replace(/\/+$/, "");
// For tests.
const clearWandboxCache = () => {
    cachedList = null;
    cachedAt = 0;
};
exports.clearWandboxCache = clearWandboxCache;
const getCompilers = () => __awaiter(void 0, void 0, void 0, function* () {
    if (cachedList && Date.now() - cachedAt < LIST_CACHE_MS)
        return cachedList;
    try {
        const list = yield (0, http_1.fetchJson)(`${baseUrl()}/api/list.json`, {}, 20000, SERVICE);
        if (!Array.isArray(list))
            throw new types_1.RunnerError(`${SERVICE} sent an unexpected compiler list.`);
        cachedList = list;
        cachedAt = Date.now();
        return list;
    }
    catch (err) {
        // Keep using an older list rather than failing.
        if (cachedList)
            return cachedList;
        throw err;
    }
});
exports.getCompilers = getCompilers;
// Compares version strings like "13.2.0" and "9.4.0" by their numbers.
const compareVersions = (a, b) => {
    var _a, _b, _c, _d;
    const pa = ((_a = a.match(/\d+/g)) === null || _a === void 0 ? void 0 : _a.map(Number)) || [];
    const pb = ((_b = b.match(/\d+/g)) === null || _b === void 0 ? void 0 : _b.map(Number)) || [];
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const diff = ((_c = pa[i]) !== null && _c !== void 0 ? _c : -1) - ((_d = pb[i]) !== null && _d !== void 0 ? _d : -1);
        if (diff !== 0)
            return diff;
    }
    return 0;
};
const UNSTABLE = /head|dev|nightly|snapshot|alpha|beta|rc\d*$/i;
// The newest stable compiler Wandbox has for a language.
const pickCompiler = (compilers, lang) => {
    const names = lang.wandbox.map((n) => n.toLowerCase());
    const matching = compilers.filter((c) => names.includes(String(c.language).toLowerCase()));
    const stable = matching.filter((c) => !UNSTABLE.test(c.name) && !UNSTABLE.test(c.version));
    const preferred = lang.prefer ? stable.filter((c) => c.name.startsWith(`${lang.prefer}-`)) : [];
    const pool = preferred.length > 0 ? preferred : stable.length > 0 ? stable : matching;
    return [...pool].sort((a, b) => compareVersions(b.version, a.version))[0];
};
exports.pickCompiler = pickCompiler;
const listWandboxRuntimes = () => __awaiter(void 0, void 0, void 0, function* () {
    const compilers = yield (0, exports.getCompilers)();
    const runtimes = [];
    for (const lang of languages_1.SERVER_LANGUAGES) {
        const compiler = (0, exports.pickCompiler)(compilers, lang);
        if (compiler) {
            runtimes.push({
                id: lang.id,
                label: lang.label,
                extensions: lang.extensions,
                version: compiler["display-name"]
                    ? `${compiler["display-name"]} ${compiler.version}`
                    : compiler.version,
            });
        }
    }
    return runtimes;
});
exports.listWandboxRuntimes = listWandboxRuntimes;
// Wandbox compiles Java as prog.java, where a top-level "public class Main" is
// a compile error. Dropping "public" from top-level classes keeps the program the same.
const prepareJava = (code) => code.replace(/^public\s+((?:final\s+|abstract\s+)?(?:class|interface|enum|record)\s)/gm, "$1");
exports.prepareJava = prepareJava;
const toNumberOrNull = (value) => {
    if (value === undefined || value === null || value === "")
        return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
};
// Joins the events of a compile.ndjson answer into one result.
const parseNdjson = (text) => {
    const answer = {
        status: null,
        signal: null,
        compiler_output: "",
        compiler_error: "",
        program_output: "",
        program_error: "",
    };
    let events = 0;
    for (const line of text.split("\n")) {
        if (!line.trim())
            continue;
        let event;
        try {
            event = JSON.parse(line);
        }
        catch (_a) {
            continue;
        }
        events++;
        const data = event.data === undefined || event.data === null ? "" : String(event.data);
        switch (event.type) {
            case "CompilerMessageS":
                answer.compiler_output += data;
                break;
            case "CompilerMessageE":
                answer.compiler_error += data;
                break;
            case "StdOut":
                answer.program_output += data;
                break;
            case "StdErr":
                answer.program_error += data;
                break;
            case "ExitCode":
                answer.status = data;
                break;
            case "Signal":
                answer.signal = data;
                break;
        }
    }
    if (events === 0)
        throw new types_1.RunnerError(`${SERVICE} sent an answer that couldn't be read.`);
    return answer;
};
exports.parseNdjson = parseNdjson;
const runOnWandbox = (lang, request) => __awaiter(void 0, void 0, void 0, function* () {
    const compilers = yield (0, exports.getCompilers)();
    const compiler = (0, exports.pickCompiler)(compilers, lang);
    if (!compiler) {
        throw new types_1.RunnerError(`${lang.label} isn't available on the code runner right now.`, 400);
    }
    const code = lang.id === "java" ? (0, exports.prepareJava)(request.main.content) : request.main.content;
    const companions = (lang.companionExtensions || []).length
        ? request.files.filter((f) => f.name !== request.main.name && lang.companionExtensions.includes((0, languages_1.extensionOf)(f.name)))
        : [];
    const body = {
        compiler: compiler.name,
        code,
        stdin: request.stdin,
        save: false,
    };
    if (companions.length > 0) {
        body.codes = companions.map((f) => ({ file: f.name, code: f.content }));
    }
    // compile.ndjson answers with one JSON event per line, e.g.
    // {"type":"StdOut","data":"hello\n"}. It is what Wandbox's own site uses.
    const text = yield (0, http_1.fetchText)(`${baseUrl()}/api/compile.ndjson`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    }, 30000, SERVICE);
    const data = (0, exports.parseNdjson)(text);
    const status = toNumberOrNull(data.status);
    const signal = data.signal ? String(data.signal) : null;
    const compileOut = data.compiler_output;
    const compileErr = data.compiler_error;
    const programOut = data.program_output;
    const programErr = data.program_error;
    // If the program produced nothing and the compiler complained, the compile failed.
    const compileFailed = !programOut && !programErr && !!compileErr && status !== 0;
    const result = {
        language: lang.label,
        version: compiler["display-name"] ? `${compiler["display-name"]} ${compiler.version}` : compiler.version,
        provider: "wandbox",
    };
    if (compileOut || compileErr || compileFailed) {
        const compileStep = {
            stdout: compileOut,
            stderr: compileErr,
            exitCode: compileFailed ? status : 0,
            signal: null,
        };
        result.compile = compileStep;
    }
    if (!compileFailed) {
        result.run = { stdout: programOut, stderr: programErr, exitCode: status, signal };
    }
    return result;
});
exports.runOnWandbox = runOnWandbox;
