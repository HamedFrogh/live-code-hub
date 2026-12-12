import express from 'express';
import axios from 'axios';
import type { AxiosError } from 'axios';
import dotenv from 'dotenv';
import ChatHistory from '../models/ChatHistory';

dotenv.config();
const router = express.Router();

const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent';
const API_KEY = process.env.GEMINI_API_KEY;

// 🔁 Load history
router.get('/history/:username', async (req, res) => {
    try {
        const history = await ChatHistory.findOne({ username: req.params.username });
        res.json({ messages: history?.messages || [] });
    } catch (err) {
        res.status(500).json({ error: 'Failed to load chat history' });
    }
});



router.post('/ask', async (req, res) => {
    const {username, message } = req.body;

    try {
        const response = await axios.post(
            `${GEMINI_API_URL}?key=${API_KEY}`,
            {
                contents: [{ parts: [{ text: message }] }]
            },
            {
                headers: {
                    'Content-Type': 'application/json'
                }
            }
        );

        const reply = response.data.candidates?.[0]?.content?.parts?.[0]?.text || 'No response';

        // Save to DB
        const chat = await ChatHistory.findOneAndUpdate(
            { username },
            {
                $push: {
                    messages: [
                        { sender: 'user', text: message },
                        { sender: 'ai', text: reply },
                    ]
                }
            },
            { new: true, upsert: true }
        );


        res.json({ reply });
    } catch (err) {
        const error = err as AxiosError;
        console.error('Gemini error:', error?.response?.data || error.message);
        res.status(500).json({ error: 'Failed to get Gemini response' });
    }
});



// DELETE /api/ai/history/:username
router.delete('/history/:username', async (req, res) => {
    try {
        const result = await ChatHistory.deleteOne({ username: req.params.username });
        res.json({ success: true, deletedCount: result.deletedCount });
    } catch (error) {
        console.error("Error deleting chat history:", error);
        res.status(500).json({ error: "Failed to delete chat history" });
    }
});

export default router;
