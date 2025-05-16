import express from 'express';
import axios from 'axios';
import type { AxiosError } from 'axios';
import dotenv from 'dotenv';

dotenv.config();
const router = express.Router();

const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';
const API_KEY = process.env.GEMINI_API_KEY;

router.post('/ask', async (req, res) => {
    const { message } = req.body;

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
        res.json({ reply });
    } catch (err) {
        const error = err as AxiosError;
        console.error('Gemini error:', error?.response?.data || error.message);
        res.status(500).json({ error: 'Failed to get Gemini response' });
    }
});

export default router;
