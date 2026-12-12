"use strict";
// Optional: runs code on a Piston server you host yourself
// (https://github.com/engineer-man/piston). Turned on by setting PISTON_URL,
// for example PISTON_URL=https://my-piston.example.com/api/v2
// If your server needs a key, set PISTON_TOKEN; it is sent as the Authorization header.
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
exports.runOnPiston = exports.listPistonRuntimes = exports.pistonConfigured = void 0;
const languages_1 = require("./languages");
const http_1 = require("./http");
const types_1 = require("./types");
const SERVICE = "The code runner (Piston)";
const pistonConfigured = () => !!process.env.PISTON_URL;
exports.pistonConfigured = pistonConfigured;
const baseUrl = () => (process.env.PISTON_URL || "").replace(/\/+$/, "");
const headers = () => {
    const h = { "Content-Type": "application/json" };
    if (process.env.PISTON_TOKEN)
        h.Authorization = process.env.PISTON_TOKEN;
    return h;
};
const findRuntime = (runtimes, lang) => runtimes.find((r) => r.language === lang.piston || (r.aliases || []).includes(lang.piston));
const listPistonRuntimes = () => __awaiter(void 0, void 0, void 0, function* () {
    const runtimes = yield (0, http_1.fetchJson)(`${baseUrl()}/runtimes`, { headers: headers() }, 20000, SERVICE);
    const out = [];
    for (const lang of languages_1.SERVER_LANGUAGES) {
        const runtime = findRuntime(runtimes, lang);
        if (runtime)
            out.push({ id: lang.id, label: lang.label, extensions: lang.extensions, version: runtime.version });
    }
    return out;
});
exports.listPistonRuntimes = listPistonRuntimes;
const runOnPiston = (lang, request) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d;
    const others = request.files.filter((f) => f.name !== request.main.name);
    const data = yield (0, http_1.fetchJson)(`${baseUrl()}/execute`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
            language: lang.piston,
            version: "*",
            files: [request.main, ...others].map((f) => ({ name: f.name, content: f.content })),
            stdin: request.stdin,
            run_timeout: 10000,
        }),
    }, 45000, SERVICE);
    if (!data || !data.run) {
        throw new types_1.RunnerError((data === null || data === void 0 ? void 0 : data.message) ? `${SERVICE}: ${data.message}` : `${SERVICE} sent an unexpected answer.`);
    }
    const result = { language: lang.label, version: String(data.version || ""), provider: "piston" };
    const compileFailed = !!data.compile && data.compile.code !== 0 && data.compile.code !== null;
    if (data.compile && (data.compile.stdout || data.compile.stderr || compileFailed)) {
        result.compile = {
            stdout: String(data.compile.stdout || ""),
            stderr: String(data.compile.stderr || ""),
            exitCode: (_a = data.compile.code) !== null && _a !== void 0 ? _a : null,
            signal: (_b = data.compile.signal) !== null && _b !== void 0 ? _b : null,
        };
    }
    if (!compileFailed) {
        result.run = {
            stdout: String(data.run.stdout || ""),
            stderr: String(data.run.stderr || ""),
            exitCode: (_c = data.run.code) !== null && _c !== void 0 ? _c : null,
            signal: (_d = data.run.signal) !== null && _d !== void 0 ? _d : null,
        };
    }
    return result;
});
exports.runOnPiston = runOnPiston;
