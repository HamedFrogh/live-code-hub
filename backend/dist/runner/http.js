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
exports.fetchJson = exports.fetchText = void 0;
const types_1 = require("./types");
// fetch with a time limit that also covers reading the answer. Returns the body
// as text, or throws a RunnerError with a message that can be shown to the user.
const fetchText = (url_1, ...args_1) => __awaiter(void 0, [url_1, ...args_1], void 0, function* (url, init = {}, timeoutMs = 30000, serviceName = "The code runner") {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const timedOut = () => new types_1.RunnerError(`${serviceName} took longer than ${Math.round(timeoutMs / 1000)} seconds and was stopped.`, 504);
    try {
        let response;
        try {
            response = yield fetch(url, Object.assign(Object.assign({}, init), { signal: controller.signal }));
        }
        catch (err) {
            if ((err === null || err === void 0 ? void 0 : err.name) === "AbortError")
                throw timedOut();
            throw new types_1.RunnerError(`${serviceName} can't be reached right now. Please try again in a minute.`);
        }
        let text;
        try {
            text = yield response.text();
        }
        catch (err) {
            if ((err === null || err === void 0 ? void 0 : err.name) === "AbortError")
                throw timedOut();
            throw new types_1.RunnerError(`${serviceName} stopped answering. Please try again in a minute.`);
        }
        if (!response.ok) {
            const busy = response.status === 429 || response.status >= 500;
            throw new types_1.RunnerError(busy
                ? `${serviceName} is busy right now (HTTP ${response.status}). Please try again in a minute.`
                : `${serviceName} refused the request (HTTP ${response.status}): ${text.slice(0, 300)}`);
        }
        return text;
    }
    finally {
        clearTimeout(timer);
    }
});
exports.fetchText = fetchText;
// fetch with a time limit. Returns the parsed JSON body, or throws a RunnerError
// with a message that can be shown to the user.
const fetchJson = (url_1, ...args_1) => __awaiter(void 0, [url_1, ...args_1], void 0, function* (url, init = {}, timeoutMs = 30000, serviceName = "The code runner") {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
        response = yield fetch(url, Object.assign(Object.assign({}, init), { signal: controller.signal }));
    }
    catch (err) {
        if ((err === null || err === void 0 ? void 0 : err.name) === "AbortError") {
            throw new types_1.RunnerError(`${serviceName} took longer than ${Math.round(timeoutMs / 1000)} seconds and was stopped.`, 504);
        }
        throw new types_1.RunnerError(`${serviceName} can't be reached right now. Please try again in a minute.`);
    }
    finally {
        clearTimeout(timer);
    }
    const text = yield response.text();
    if (!response.ok) {
        const busy = response.status === 429 || response.status >= 500;
        throw new types_1.RunnerError(busy
            ? `${serviceName} is busy right now (HTTP ${response.status}). Please try again in a minute.`
            : `${serviceName} refused the request (HTTP ${response.status}): ${text.slice(0, 300)}`);
    }
    try {
        return JSON.parse(text);
    }
    catch (_a) {
        throw new types_1.RunnerError(`${serviceName} sent an answer that couldn't be read.`);
    }
});
exports.fetchJson = fetchJson;
