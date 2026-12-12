"use strict";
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
exports.createRateLimiter = exports.listRuntimes = exports.runCode = exports.parseRunBody = exports.LIMITS = exports.RunnerError = void 0;
const languages_1 = require("./languages");
const piston_1 = require("./piston");
const types_1 = require("./types");
const wandbox_1 = require("./wandbox");
var types_2 = require("./types");
Object.defineProperty(exports, "RunnerError", { enumerable: true, get: function () { return types_2.RunnerError; } });
exports.LIMITS = {
    codeBytes: 200 * 1024,
    stdinBytes: 64 * 1024,
    files: 20,
    totalBytes: 500 * 1024,
    // Output longer than this is cut, so the browser stays responsive.
    outputChars: 100 * 1024,
};
const isFile = (value) => value && typeof value.name === "string" && typeof value.content === "string" && value.name.length <= 200;
// Checks the request body from the browser and turns it into a RunRequest.
const parseRunBody = (body) => {
    if (!body || typeof body !== "object")
        throw new types_1.RunnerError("Nothing to run.", 400);
    const main = body.main;
    if (!isFile(main))
        throw new types_1.RunnerError("The file to run is missing.", 400);
    if (Buffer.byteLength(main.content) > exports.LIMITS.codeBytes) {
        throw new types_1.RunnerError("This file is too large to run (the limit is 200 KB).", 400);
    }
    const stdin = typeof body.stdin === "string" ? body.stdin : "";
    if (Buffer.byteLength(stdin) > exports.LIMITS.stdinBytes) {
        throw new types_1.RunnerError("The input is too large (the limit is 64 KB).", 400);
    }
    const files = Array.isArray(body.files) ? body.files.filter(isFile).slice(0, exports.LIMITS.files) : [];
    const total = files.reduce((sum, f) => sum + Buffer.byteLength(f.content), Buffer.byteLength(main.content));
    if (total > exports.LIMITS.totalBytes)
        throw new types_1.RunnerError("These files are too large to run together.", 400);
    const languageHint = typeof body.language === "string" && body.language ? body.language : main.name;
    return { languageHint, request: { main, files, stdin } };
};
exports.parseRunBody = parseRunBody;
const cut = (text) => text.length > exports.LIMITS.outputChars
    ? `${text.slice(0, exports.LIMITS.outputChars)}\n\n[Output cut: it was longer than ${exports.LIMITS.outputChars / 1024} KB]`
    : text;
const trimResult = (result) => {
    for (const step of [result.compile, result.run]) {
        if (step) {
            step.stdout = cut(step.stdout);
            step.stderr = cut(step.stderr);
        }
    }
    return result;
};
const runCode = (languageHint, request) => __awaiter(void 0, void 0, void 0, function* () {
    const lang = (0, languages_1.findLanguage)(languageHint);
    if (!lang) {
        throw new types_1.RunnerError(`Files ending in ".${languageHint.split(".").pop()}" can't be run. Try a file such as main.py, main.cpp or Main.java.`, 400);
    }
    const result = (0, piston_1.pistonConfigured)() ? yield (0, piston_1.runOnPiston)(lang, request) : yield (0, wandbox_1.runOnWandbox)(lang, request);
    return trimResult(result);
});
exports.runCode = runCode;
const listRuntimes = () => __awaiter(void 0, void 0, void 0, function* () {
    return (0, piston_1.pistonConfigured)()
        ? { provider: "piston", languages: yield (0, piston_1.listPistonRuntimes)() }
        : { provider: "wandbox", languages: yield (0, wandbox_1.listWandboxRuntimes)() };
});
exports.listRuntimes = listRuntimes;
// A small per-user limit, so one person (or a loop) can't flood the free runner.
const createRateLimiter = (maxRuns, windowMs) => {
    const history = new Map();
    return (key, now = Date.now()) => {
        const recent = (history.get(key) || []).filter((t) => now - t < windowMs);
        if (recent.length >= maxRuns) {
            history.set(key, recent);
            return false;
        }
        recent.push(now);
        history.set(key, recent);
        return true;
    };
};
exports.createRateLimiter = createRateLimiter;
