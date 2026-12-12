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
dotenv_1.default.config();
const router = express_1.default.Router();
const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent';
const API_KEY = process.env.GEMINI_API_KEY;
// 🔁 Load history
router.get('/history/:username', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const history = yield ChatHistory_1.default.findOne({ username: req.params.username });
        res.json({ messages: (history === null || history === void 0 ? void 0 : history.messages) || [] });
    }
    catch (err) {
        res.status(500).json({ error: 'Failed to load chat history' });
    }
}));
router.post('/ask', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d, _e, _f;
    const { username, message } = req.body;
    try {
        const response = yield axios_1.default.post(`${GEMINI_API_URL}?key=${API_KEY}`, {
            contents: [{ parts: [{ text: message }] }]
        }, {
            headers: {
                'Content-Type': 'application/json'
            }
        });
        const reply = ((_e = (_d = (_c = (_b = (_a = response.data.candidates) === null || _a === void 0 ? void 0 : _a[0]) === null || _b === void 0 ? void 0 : _b.content) === null || _c === void 0 ? void 0 : _c.parts) === null || _d === void 0 ? void 0 : _d[0]) === null || _e === void 0 ? void 0 : _e.text) || 'No response';
        // Save to DB
        const chat = yield ChatHistory_1.default.findOneAndUpdate({ username }, {
            $push: {
                messages: [
                    { sender: 'user', text: message },
                    { sender: 'ai', text: reply },
                ]
            }
        }, { new: true, upsert: true });
        res.json({ reply });
    }
    catch (err) {
        const error = err;
        console.error('Gemini error:', ((_f = error === null || error === void 0 ? void 0 : error.response) === null || _f === void 0 ? void 0 : _f.data) || error.message);
        res.status(500).json({ error: 'Failed to get Gemini response' });
    }
}));
// DELETE /api/ai/history/:username
router.delete('/history/:username', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const result = yield ChatHistory_1.default.deleteOne({ username: req.params.username });
        res.json({ success: true, deletedCount: result.deletedCount });
    }
    catch (error) {
        console.error("Error deleting chat history:", error);
        res.status(500).json({ error: "Failed to delete chat history" });
    }
}));
exports.default = router;
