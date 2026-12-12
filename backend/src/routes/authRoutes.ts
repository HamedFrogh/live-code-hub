import express from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import User from '../models/User';
import passport from "passport";

const router = express.Router();
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";

// Register a new user
router.post('/register', async (req, res): Promise<any> => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (username.length < 3) {
        return res.status(400).json({ message: 'Username must be at least 3 characters long.' });
    }
    if (password.length < 6) {
        return res.status(400).json({ message: 'Password must be at least 6 characters long.' });
    }

    try {
        // Check if the user already exists
        const existingUser = await User.findOne({ username });
        if (existingUser) {
            if (existingUser.password) {
                return res.status(400).json({ message: 'User already registered. Please login.' });
            } else {
                return res.status(400).json({ message: 'This username is already linked to a Google account. Please login using Google.' });
            }
        }


        // Hash the password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Create a new user
        const newUser = new User({ username, password: hashedPassword});
        await newUser.save();

        res.status(201).json({ message: 'User registered successfully' });
    } catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({ message: 'Error registering user' });
    }
});


// Login a user
router.post('/login', async (req, res): Promise<any> => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
        return res.status(400).json({ message: 'Please enter your username and password.' });
    }

    try {
        // Check if the user exists. New accounts are saved in lowercase,
        // so also try the lowercase form when the exact name is not found.
        const user =
            (await User.findOne({ username })) ||
            (await User.findOne({ username: username.toLowerCase() }));
        if (!user) {
            return res.status(404).json({ message: 'User not found. Please sign up first.' });
        }

        if (!user.password) {
            return res.status(400).json({ message: 'This account was created with Google login. Please log in using Google.' });
        }




        // Compare the password
        const isPasswordValid = await bcrypt.compare(password, user.password);
        if (!isPasswordValid) {
            return res.status(400).json({ message: 'Invalid credentials' });
        }

        // Generate a JWT token
        const token = jwt.sign(
            { id: user._id, username: user.username },
            process.env.JWT_SECRET || '',
            // Same lifetime as Google sign-in, so people are not logged out mid-session.
            { expiresIn: '7d' }
        );

        res.status(200).json({ token, username: user.username });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ message: 'Error logging in' });
    }
});


router.get("/google/signup", passport.authenticate("google-signup", { scope: ["profile", "email"] }));
router.get("/google/login", passport.authenticate("google-login", { scope: ["profile", "email"] }));


router.get(
    "/google/signup/callback",
    passport.authenticate("google-signup", {
        failureRedirect: `${FRONTEND_URL}/login?error=already_registered`,
        session: false,
    }),
    (_req, res) => {
        // Redirect to login after successful signup
        res.redirect(`${FRONTEND_URL}/login?info=signup_success`);
    }
);

router.get(
    "/google/login/callback",
    passport.authenticate("google-login", {
        failureRedirect: `${FRONTEND_URL}/login?error=not_registered`,
        session: false,
    }),
    (req: any, res) => {
        const token = jwt.sign(
            { id: req.user._id, username: req.user.username },
            process.env.JWT_SECRET!,
            { expiresIn: "7d" }
        );
        res.redirect(
            `${FRONTEND_URL}/google-success?token=${encodeURIComponent(token)}&username=${encodeURIComponent(req.user.username)}`
        );
    }
);



export default router;
