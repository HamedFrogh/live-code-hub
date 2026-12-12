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
const bcrypt_1 = __importDefault(require("bcrypt"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const User_1 = __importDefault(require("../models/User"));
const passport_1 = __importDefault(require("passport"));
const router = express_1.default.Router();
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";
// Register a new user
router.post('/register', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    const username = typeof ((_a = req.body) === null || _a === void 0 ? void 0 : _a.username) === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof ((_b = req.body) === null || _b === void 0 ? void 0 : _b.password) === 'string' ? req.body.password : '';
    if (username.length < 3) {
        return res.status(400).json({ message: 'Username must be at least 3 characters long.' });
    }
    if (password.length < 6) {
        return res.status(400).json({ message: 'Password must be at least 6 characters long.' });
    }
    try {
        // Check if the user already exists
        const existingUser = yield User_1.default.findOne({ username });
        if (existingUser) {
            if (existingUser.password) {
                return res.status(400).json({ message: 'User already registered. Please login.' });
            }
            else {
                return res.status(400).json({ message: 'This username is already linked to a Google account. Please login using Google.' });
            }
        }
        // Hash the password
        const hashedPassword = yield bcrypt_1.default.hash(password, 10);
        // Create a new user
        const newUser = new User_1.default({ username, password: hashedPassword });
        yield newUser.save();
        res.status(201).json({ message: 'User registered successfully' });
    }
    catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({ message: 'Error registering user' });
    }
}));
// Login a user
router.post('/login', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    const username = typeof ((_a = req.body) === null || _a === void 0 ? void 0 : _a.username) === 'string' ? req.body.username.trim() : '';
    const password = typeof ((_b = req.body) === null || _b === void 0 ? void 0 : _b.password) === 'string' ? req.body.password : '';
    if (!username || !password) {
        return res.status(400).json({ message: 'Please enter your username and password.' });
    }
    try {
        // Check if the user exists. New accounts are saved in lowercase,
        // so also try the lowercase form when the exact name is not found.
        const user = (yield User_1.default.findOne({ username })) ||
            (yield User_1.default.findOne({ username: username.toLowerCase() }));
        if (!user) {
            return res.status(404).json({ message: 'User not found. Please sign up first.' });
        }
        if (!user.password) {
            return res.status(400).json({ message: 'This account was created with Google login. Please log in using Google.' });
        }
        // Compare the password
        const isPasswordValid = yield bcrypt_1.default.compare(password, user.password);
        if (!isPasswordValid) {
            return res.status(400).json({ message: 'Invalid credentials' });
        }
        // Generate a JWT token
        const token = jsonwebtoken_1.default.sign({ id: user._id, username: user.username }, process.env.JWT_SECRET || '', 
        // Same lifetime as Google sign-in, so people are not logged out mid-session.
        { expiresIn: '7d' });
        res.status(200).json({ token, username: user.username });
    }
    catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ message: 'Error logging in' });
    }
}));
router.get("/google/signup", passport_1.default.authenticate("google-signup", { scope: ["profile", "email"] }));
router.get("/google/login", passport_1.default.authenticate("google-login", { scope: ["profile", "email"] }));
// Both Google callbacks sign the user in. If the account did not exist yet,
// findOrCreateGoogleUser (passportConfig) has just created it.
const KNOWN_GOOGLE_ERRORS = ["email_in_use", "google_failed"];
const googleCallback = (strategy) => (req, res, next) => {
    passport_1.default.authenticate(strategy, { session: false }, (err, user, info) => {
        if (err || !user) {
            if (err)
                console.error(`Google ${strategy} error:`, err);
            const reason = (info === null || info === void 0 ? void 0 : info.message) && KNOWN_GOOGLE_ERRORS.includes(info.message)
                ? info.message
                : "google_failed";
            return res.redirect(`${FRONTEND_URL}/login?error=${reason}`);
        }
        const token = jsonwebtoken_1.default.sign({ id: user._id, username: user.username }, process.env.JWT_SECRET, { expiresIn: "7d" });
        return res.redirect(`${FRONTEND_URL}/google-success?token=${encodeURIComponent(token)}&username=${encodeURIComponent(user.username)}`);
    })(req, res, next);
};
router.get("/google/signup/callback", googleCallback("google-signup"));
router.get("/google/login/callback", googleCallback("google-login"));
exports.default = router;
