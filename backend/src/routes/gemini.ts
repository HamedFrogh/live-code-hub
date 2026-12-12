import express from 'express';
import axios from 'axios';
import type { AxiosError } from 'axios';
import dotenv from 'dotenv';
import ChatHistory from '../models/ChatHistory';
import { authenticateToken, getAuthUsername } from '../middleware/authMiddleware';

dotenv.config();
const router = express.Router();

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const API_KEY = process.env.GEMINI_API_KEY;

// Models are tried in order: the first is preferred, the rest are fallbacks.
// Override with GEMINI_MODELS, a comma-separated list, e.g. "gemini-4-hydrogen,gemini-3.8-flash".
const DEFAULT_MODELS = ['gemini-4-hydrogen', 'gemini-3.8-flash'];
const MODELS = (() => {
    const fromEnv = (process.env.GEMINI_MODELS || '')
        .split(',')
        .map((m) => m.trim())
        .filter((m) => /^[a-z0-9][a-z0-9.-]*$/i.test(m));
    return fromEnv.length > 0 ? fromEnv : DEFAULT_MODELS;
})();

const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 20000;
// Stop starting new attempts after this long, so the user isn't left waiting.
const TOTAL_BUDGET_MS = 45000;
const MAX_MESSAGE_LENGTH = 20000;
// Google answers 429 or 503 when the model is busy; these are worth a retry or a fallback.
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
// 404 means the model name is unknown, 403 that this key may not use it.
const MODEL_UNUSABLE_STATUS = new Set([403, 404]);
// After a model turns out unusable, skip it for a while instead of asking again on every message.
const UNUSABLE_SKIP_MS = 10 * 60 * 1000;
const unusableUntil = new Map<string, number>();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const callModel = async (model: string, message: string): Promise<string> => {
    const response = await axios.post(
        `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`,
        { contents: [{ parts: [{ text: message }] }] },
        {
            headers: {
                'Content-Type': 'application/json',
                // Sent as a header so the key never appears in URLs or logs.
                'x-goog-api-key': API_KEY || '',
            },
            timeout: REQUEST_TIMEOUT_MS,
        },
    );

    const parts = response.data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts)
        ? parts.map((p: { text?: string }) => p.text || '').join('').trim()
        : '';
    return text || 'Sorry, I could not come up with an answer to that. Please try rephrasing your question.';
};

const errorSummary = (err: unknown) => {
    const error = err as AxiosError<any>;
    return `${error?.response?.status ?? ''} ${error?.response?.data?.error?.message || error?.message || ''}`.trim();
};

// Each round tries every usable model in order, so a busy first model falls back
// to the next one right away. If all are busy, wait (1s, then 2s) and go again.
const askGemini = async (message: string): Promise<string> => {
    const startedAt = Date.now();
    let lastError: unknown;
    const now = Date.now();
    let candidates = MODELS.filter((m) => (unusableUntil.get(m) ?? 0) <= now);
    if (candidates.length === 0) candidates = [...MODELS];

    for (let attempt = 1; attempt <= MAX_ATTEMPTS && candidates.length > 0; attempt++) {
        for (const model of [...candidates]) {
            if (Date.now() - startedAt > TOTAL_BUDGET_MS) throw lastError;
            try {
                const reply = await callModel(model, message);
                unusableUntil.delete(model);
                if (model !== MODELS[0]) console.warn(`Gemini: answered by fallback model ${model}`);
                return reply;
            } catch (err) {
                lastError = err;
                const status = (err as AxiosError)?.response?.status;
                console.warn(`Gemini: ${model} failed (attempt ${attempt}):`, errorSummary(err));

                if (status !== undefined && MODEL_UNUSABLE_STATUS.has(status)) {
                    // Not worth retrying this model; move on to the next one.
                    unusableUntil.set(model, Date.now() + UNUSABLE_SKIP_MS);
                    candidates = candidates.filter((m) => m !== model);
                    continue;
                }
                const retryable = status === undefined || RETRYABLE_STATUS.has(status);
                // Anything else (a bad request, a bad key) would fail on every model too.
                if (!retryable) throw err;
            }
        }
        if (candidates.length === 0 || attempt === MAX_ATTEMPTS) break;
        await sleep(1000 * attempt);
    }

    throw lastError;
};

// All AI routes act on the logged-in user's own history only.
router.use(authenticateToken);

// Load history
router.get('/history/:username', async (req, res) => {
    try {
        const history = await ChatHistory.findOne({ username: getAuthUsername(req) });
        res.json({ messages: history?.messages || [] });
    } catch (err) {
        res.status(500).json({ error: 'Failed to load chat history' });
    }
});

router.post('/ask', async (req, res): Promise<any> => {
    const username = getAuthUsername(req);
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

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

    let reply: string;
    try {
        reply = await askGemini(message);
    } catch (err) {
        const status = (err as AxiosError)?.response?.status;
        console.error('Gemini error, all models failed:', errorSummary(err));

        if (status === undefined || RETRYABLE_STATUS.has(status)) {
            return res.status(503).json({
                error: 'The AI assistant is busy right now. Please try again in a minute.',
            });
        }
        return res.status(502).json({ error: 'The AI assistant could not answer. Please try again.' });
    }

    try {
        await ChatHistory.findOneAndUpdate(
            { username },
            {
                $push: {
                    messages: [
                        { sender: 'user', text: message },
                        { sender: 'ai', text: reply },
                    ],
                },
            },
            { new: true, upsert: true },
        );
    } catch (err) {
        // The answer is still useful even if saving it failed.
        console.error('Failed to save chat history:', (err as Error).message);
    }

    res.json({ reply });
});

// DELETE /api/ai/history/:username
router.delete('/history/:username', async (req, res) => {
    try {
        const result = await ChatHistory.deleteOne({ username: getAuthUsername(req) });
        res.json({ success: true, deletedCount: result.deletedCount });
    } catch (error) {
        console.error('Error deleting chat history:', error);
        res.status(500).json({ error: 'Failed to delete chat history' });
    }
});

export default router;
