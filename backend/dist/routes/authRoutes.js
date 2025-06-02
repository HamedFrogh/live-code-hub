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
    const { username, password } = req.body;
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
        res.status(500).json({ message: 'Error registering user', error });
    }
}));
// Login a user
router.post('/login', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { username, password } = req.body;
    try {
        // Check if the user exists
        const user = yield User_1.default.findOne({ username });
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
        const token = jsonwebtoken_1.default.sign({ id: user._id, username: user.username }, process.env.JWT_SECRET || '', { expiresIn: '1h' });
        res.status(200).json({ token, username: user.username });
    }
    catch (error) {
        res.status(500).json({ message: 'Error logging in', error });
    }
}));
router.get("/google/signup", passport_1.default.authenticate("google-signup", { scope: ["profile", "email"] }));
router.get("/google/login", passport_1.default.authenticate("google-login", { scope: ["profile", "email"] }));
router.get("/google/signup/callback", passport_1.default.authenticate("google-signup", {
    failureRedirect: `${FRONTEND_URL}/login?error=already_registered`,
    session: false,
}), (_req, res) => {
    // Redirect to login after successful signup
    res.redirect(`${FRONTEND_URL}/login?info=signup_success`);
});
router.get("/google/login/callback", passport_1.default.authenticate("google-login", {
    failureRedirect: `${FRONTEND_URL}/login?error=not_registered`,
    session: false,
}), (req, res) => {
    const token = jsonwebtoken_1.default.sign({ id: req.user._id, username: req.user.username }, process.env.JWT_SECRET, { expiresIn: "7d" });
    res.redirect(`${FRONTEND_URL}/google-success?token=${token}&username=${req.user.username}`);
});
exports.default = router;
