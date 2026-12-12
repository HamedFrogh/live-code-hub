import React, { useState, useRef, useEffect } from 'react';
import axios, { AxiosError } from 'axios';
import ReactMarkdown from 'react-markdown';
import { authHeaders, getAuthUsername, logout } from '@/utils/authUtils';

type Message = {
    sender: 'user' | 'ai';
    text: string;
};

const STORAGE_KEY = 'ai-chat-history';

// Turns a failed request into a message the user can act on.
const errorText = (err: unknown): string => {
    const error = err as AxiosError<{ error?: string; message?: string }>;
    const serverMessage = error.response?.data?.error || error.response?.data?.message;
    if (serverMessage) return `⚠️ ${serverMessage}`;
    if (!error.response) return '⚠️ Could not reach the server. Check your connection and try again.';
    return '⚠️ Error getting response. Please try again.';
};

const AIAssistant: React.FC = () => {
    const [input, setInput] = useState('');
    const [messages, setMessages] = useState<Message[]>([]);
    const [loading, setLoading] = useState(false);
    const bottomRef = useRef<HTMLDivElement>(null);

    const [username, setUsername] = useState(
        () => getAuthUsername() || localStorage.getItem('username') || '',
    );

    // Listen for username changes in localStorage (e.g., after login)
    useEffect(() => {
        const handleStorage = () => {
            const storedUsername = getAuthUsername() || localStorage.getItem('username');
            if (storedUsername && storedUsername !== username) {
                setUsername(storedUsername);
            }
        };
        window.addEventListener('storage', handleStorage);
        return () => window.removeEventListener('storage', handleStorage);
    }, [username]);

    // Load saved messages on mount and when username changes
    useEffect(() => {
        if (!username) return;
        const fetchHistory = async () => {
            try {
                const res = await axios.get(`/api/ai/history/${encodeURIComponent(username)}`, {
                    headers: authHeaders(),
                });
                setMessages(res.data.messages || []);
            } catch (err) {
                if ((err as AxiosError).response?.status === 401) {
                    logout();
                    return;
                }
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
            await axios.delete(`/api/ai/history/${encodeURIComponent(username)}`, {
                headers: authHeaders(),
            });
            setMessages([]);
        } catch (err) {
            console.error('Failed to reset chat:', err);
        }
    };

    // Scroll to bottom on message update
    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    }, [messages]);

    const sendMessage = async () => {
        const text = input.trim();
        if (!text || loading) return;

        setMessages(prev => [...prev, { sender: 'user', text }]);
        setInput('');
        setLoading(true);

        try {
            const res = await axios.post(
                '/api/ai/ask',
                { username, message: text },
                { headers: authHeaders() },
            );
            setMessages(prev => [...prev, { sender: 'ai', text: res.data.reply }]);
        } catch (error) {
            setMessages(prev => [...prev, { sender: 'ai', text: errorText(error) }]);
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
        <div className="flex min-h-0 w-full flex-1 flex-col gap-2">
            <button
                onClick={handleReset}
                className="ml-auto text-sm text-red-400 hover:underline"
            >
                Clear Chat
            </button>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto rounded-md bg-darkHover p-2">
                {messages.length === 0 && !loading && (
                    <p className="p-2 text-sm text-gray-400">
                        Ask a question about your code to get started.
                    </p>
                )}
                {messages.map((msg, i) => (
                    <div
                        key={i}
                        className={`max-w-[85%] break-words rounded-md p-2 text-sm ${
                            msg.sender === 'user'
                                ? 'ml-auto whitespace-pre-wrap bg-primary text-black'
                                : 'mr-auto bg-dark text-white'
                        }`}
                    >
                        <div className="ai-markdown">
                            <ReactMarkdown>{msg.text}</ReactMarkdown>
                        </div>
                    </div>
                ))}
                {loading && (
                    <div className="text-sm italic text-gray-400">AI is typing...</div>
                )}
                <div ref={bottomRef} />
            </div>
            <div className="flex gap-2">
                <textarea
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    rows={2}
                    placeholder="Type your question..."
                    className="min-w-0 flex-1 resize-none rounded-md border border-gray-500 bg-dark p-2 text-white outline-none focus:border-primary"
                />
                <button
                    onClick={sendMessage}
                    className="rounded-md bg-primary px-4 py-2 font-semibold text-black disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={loading || !input.trim()}
                >
                    Send
                </button>
            </div>
        </div>
    );
};

export default AIAssistant;
