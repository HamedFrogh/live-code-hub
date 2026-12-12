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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const authMiddleware_1 = require("../middleware/authMiddleware");
const runner_1 = require("../runner");
const router = express_1.default.Router();
// 20 runs a minute per user is plenty for normal use and protects the free runner.
const allowRun = (0, runner_1.createRateLimiter)(20, 60 * 1000);
const sendError = (res, err, fallback) => {
    if (err instanceof runner_1.RunnerError) {
        res.status(err.status).json({ message: err.message });
        return;
    }
    console.error(fallback, err);
    res.status(500).json({ message: fallback });
};
// The languages that run on the server, with the compiler version used for each.
router.get("/languages", (_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        res.json(yield (0, runner_1.listRuntimes)());
    }
    catch (err) {
        sendError(res, err, "Couldn't load the list of languages.");
    }
}));
// Runs one file. Body: { main: {name, content}, files?: [{name, content}], stdin?: string, language?: string }
router.post("/", authMiddleware_1.authenticateToken, (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    const username = (0, authMiddleware_1.getAuthUsername)(req);
    if (!allowRun(username)) {
        res.status(429).json({ message: "You're running code very fast. Please wait a few seconds and try again." });
        return;
    }
    try {
        const { languageHint, request } = (0, runner_1.parseRunBody)(req.body);
        const started = Date.now();
        const result = yield (0, runner_1.runCode)(languageHint, request);
        console.log(`Run: ${result.language} via ${result.provider} for ${username} in ${Date.now() - started} ms, exit ${(_b = (_a = result.run) === null || _a === void 0 ? void 0 : _a.exitCode) !== null && _b !== void 0 ? _b : "compile error"}`);
        res.json(result);
    }
    catch (err) {
        if (err instanceof runner_1.RunnerError)
            console.warn(`Run failed for ${username}: ${err.message}`);
        sendError(res, err, "Running the code failed.");
    }
}));
exports.default = router;
