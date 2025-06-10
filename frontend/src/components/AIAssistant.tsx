import React, { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import ReactMarkdown from 'react-markdown';

type Message = {
    sender: 'user' | 'ai';
    text: string;
};

const STORAGE_KEY = 'ai-chat-history';





const AIAssistant: React.FC = () => {
    const [input, setInput] = useState('');
    const [messages, setMessages] = useState<Message[]>([]);
    const [loading, setLoading] = useState(false);
    const bottomRef = useRef<HTMLDivElement>(null);


    const [username, setUsername] = useState(() => localStorage.getItem('username') || 'guest123');

    // Listen for username changes in localStorage (e.g., after login)
    useEffect(() => {
        const handleStorage = () => {
            const storedUsername = localStorage.getItem('username');
            if (storedUsername && storedUsername !== username) {
                setUsername(storedUsername);
            }
        };
        window.addEventListener('storage', handleStorage);
        return () => window.removeEventListener('storage', handleStorage);
    }, [username]);

    // Load saved messages on mount and when username changes
    useEffect(() => {
        // Only fetch if username is set and not default
        if (!username || username === 'guest123') return;
        const fetchHistory = async () => {
            try {
                const res = await axios.get(`/api/ai/history/${username}`);
                setMessages(res.data.messages || []);
            } catch (err) {
                console.error('Failed to load chat history:', err);
            }
        };

        fetchHistory();
    }, [username]);


    const handleReset = async () => {
        if (!username) return;

        const confirmed = window.confirm("Are you sure you want to delete your chat history?");
        if (!confirmed) return;

        try {
            await axios.delete(`/api/ai/history/${username}`);
            setMessages([]);
        } catch (err) {
            console.error('Failed to reset chat:', err);
        }
    };


    // Scroll to bottom on message update
    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
        localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    }, [messages]);


    const sendMessage = async () => {
        if (!input.trim()) return;

        const userMsg = { sender: 'user' as const, text: input };
        setMessages(prev => [...prev, userMsg]);
        setInput('');
        setLoading(true);

        try {
            const res = await axios.post('/api/ai/ask', {username,  message: input });
            const aiMsg = { sender: 'ai' as const, text: res.data.reply };
            setMessages(prev => [...prev, aiMsg]);
        } catch (error) {
            setMessages(prev => [...prev, { sender: 'ai', text: '⚠️ Error getting response.' }]);
        } finally {
            setLoading(false);
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    };

    return (
        <div className="w-full max-w-xl mx-auto bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg shadow p-4 flex flex-col h-[70vh]">
            <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-200 mb-2">AI Assistant</h2>
            <button
                onClick={handleReset}
                className="text-sm text-red-500 hover:underline ml-auto"
            >
                Clear Chat
            </button>
            <div className="flex-1 overflow-y-auto space-y-2 p-2 border rounded bg-gray-50 dark:bg-gray-800">
                {messages.map((msg, i) => (
                    <div
                        key={i}
                        className={`p-2 rounded text-sm whitespace-pre-wrap break-words ${
                            msg.sender === 'user'
                                ? 'bg-blue-500 text-white self-end ml-auto max-w-[80%]'
                                : 'bg-gray-200 dark:bg-gray-700 text-black dark:text-white self-start mr-auto max-w-[80%]'
                        }`}
                    >
                        <div className="prose prose-sm dark:prose-invert">
                            <ReactMarkdown>{msg.text}</ReactMarkdown>
                        </div>
                    </div>

                ))}
                {loading && (
                    <div className="text-sm text-gray-500 dark:text-gray-400 italic">AI is typing...</div>
                )}
                <div ref={bottomRef} />
            </div>
            <div className="mt-3 flex gap-2">
        <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            placeholder="Type your question..."
            className="flex-1 resize-none rounded border border-gray-300 dark:border-gray-600 p-2 dark:bg-gray-900 dark:text-white"
        />
                <button
                    onClick={sendMessage}
                    className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded disabled:opacity-50"
                    disabled={loading}
                >
                    Send
                </button>
            </div>
        </div>
    );
};

export default AIAssistant;
