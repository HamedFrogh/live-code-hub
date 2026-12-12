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
const axios_1 = __importDefault(require("axios"));
const dotenv_1 = __importDefault(require("dotenv"));
const ChatHistory_1 = __importDefault(require("../models/ChatHistory"));
const authMiddleware_1 = require("../middleware/authMiddleware");
dotenv_1.default.config();
const router = express_1.default.Router();
const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent';
const API_KEY = process.env.GEMINI_API_KEY;
const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 20000;
const MAX_MESSAGE_LENGTH = 20000;
// Google answers 429 or 503 when the model is busy; these are worth a retry.
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const askGemini = (message) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d, _e;
    let lastError;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        try {
            const response = yield axios_1.default.post(GEMINI_API_URL, { contents: [{ parts: [{ text: message }] }] }, {
                headers: {
                    'Content-Type': 'application/json',
                    // Sent as a header so the key never appears in URLs or logs.
                    'x-goog-api-key': API_KEY || '',
                },
                timeout: REQUEST_TIMEOUT_MS,
            });
            const parts = (_d = (_c = (_b = (_a = response.data) === null || _a === void 0 ? void 0 : _a.candidates) === null || _b === void 0 ? void 0 : _b[0]) === null || _c === void 0 ? void 0 : _c.content) === null || _d === void 0 ? void 0 : _d.parts;
            const text = Array.isArray(parts)
                ? parts.map((p) => p.text || '').join('').trim()
                : '';
            return text || 'Sorry, I could not come up with an answer to that. Please try rephrasing your question.';
        }
        catch (err) {
            lastError = err;
            const status = (_e = err === null || err === void 0 ? void 0 : err.response) === null || _e === void 0 ? void 0 : _e.status;
            const retryable = status === undefined || RETRYABLE_STATUS.has(status);
            if (!retryable || attempt === MAX_ATTEMPTS)
                break;
            // Back off 1s, then 2s, before trying again.
            yield sleep(1000 * attempt);
        }
    }
    throw lastError;
});
// All AI routes act on the logged-in user's own history only.
router.use(authMiddleware_1.authenticateToken);
// Load history
router.get('/history/:username', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const history = yield ChatHistory_1.default.findOne({ username: (0, authMiddleware_1.getAuthUsername)(req) });
        res.json({ messages: (history === null || history === void 0 ? void 0 : history.messages) || [] });
    }
    catch (err) {
        res.status(500).json({ error: 'Failed to load chat history' });
    }
}));
router.post('/ask', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d, _e;
    const username = (0, authMiddleware_1.getAuthUsername)(req);
    const message = typeof ((_a = req.body) === null || _a === void 0 ? void 0 : _a.message) === 'string' ? req.body.message.trim() : '';
    if (!message) {
        return res.status(400).json({ error: 'Please type a question first.' });
    }
    if (message.length > MAX_MESSAGE_LENGTH) {
        return res.status(400).json({ error: 'That message is too long. Please shorten it and try again.' });
    }
    if (!API_KEY) {
        console.error('Gemini error: GEMINI_API_KEY is not set');
        return res.status(500).json({ error: 'The AI assistant is not set up on the server.' });
    }
    let reply;
    try {
        reply = yield askGemini(message);
    }
    catch (err) {
        const error = err;
        const status = (_b = error === null || error === void 0 ? void 0 : error.response) === null || _b === void 0 ? void 0 : _b.status;
        console.error('Gemini error:', status !== null && status !== void 0 ? status : '', ((_e = (_d = (_c = error === null || error === void 0 ? void 0 : error.response) === null || _c === void 0 ? void 0 : _c.data) === null || _d === void 0 ? void 0 : _d.error) === null || _e === void 0 ? void 0 : _e.message) || error.message);
        if (status === 429 || status === 503 || status === undefined) {
            return res.status(503).json({
                error: 'The AI assistant is busy right now. Please try again in a minute.',
            });
        }
        return res.status(502).json({ error: 'The AI assistant could not answer. Please try again.' });
    }
    try {
        yield ChatHistory_1.default.findOneAndUpdate({ username }, {
            $push: {
                messages: [
                    { sender: 'user', text: message },
                    { sender: 'ai', text: reply },
                ],
            },
        }, { new: true, upsert: true });
    }
    catch (err) {
        // The answer is still useful even if saving it failed.
        console.error('Failed to save chat history:', err.message);
    }
    res.json({ reply });
}));
// DELETE /api/ai/history/:username
router.delete('/history/:username', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const result = yield ChatHistory_1.default.deleteOne({ username: (0, authMiddleware_1.getAuthUsername)(req) });
        res.json({ success: true, deletedCount: result.deletedCount });
    }
    catch (error) {
        console.error('Error deleting chat history:', error);
        res.status(500).json({ error: 'Failed to delete chat history' });
    }
}));
exports.default = router;
