import express from 'express';
import axios from 'axios';
import type { AxiosError } from 'axios';
import dotenv from 'dotenv';
import ChatHistory from '../models/ChatHistory';
import { authenticateToken, getAuthUsername } from '../middleware/authMiddleware';

dotenv.config();
const router = express.Router();

const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent';
const API_KEY = process.env.GEMINI_API_KEY;

const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 20000;
const MAX_MESSAGE_LENGTH = 20000;
// Google answers 429 or 503 when the model is busy; these are worth a retry.
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const askGemini = async (message: string): Promise<string> => {
    let lastError: unknown;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        try {
            const response = await axios.post(
                GEMINI_API_URL,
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
        } catch (err) {
            lastError = err;
            const status = (err as AxiosError)?.response?.status;
            const retryable = status === undefined || RETRYABLE_STATUS.has(status);
            if (!retryable || attempt === MAX_ATTEMPTS) break;
            // Back off 1s, then 2s, before trying again.
            await sleep(1000 * attempt);
        }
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
        const error = err as AxiosError<any>;
        const status = error?.response?.status;
        console.error('Gemini error:', status ?? '', error?.response?.data?.error?.message || error.message);

        if (status === 429 || status === 503 || status === undefined) {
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
