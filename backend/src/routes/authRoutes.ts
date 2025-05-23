import express from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import User from '../models/User';
import passport from "passport";

const router = express.Router();

// Register a new user
router.post('/register', async (req, res): Promise<any> => {
    const { username, password } = req.body;

    try {
        // Check if the user already exists
        const existingUser = await User.findOne({ username });
        if (existingUser) {
            return res.status(400).json({ message: 'User already exists' });
        }

        // Hash the password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Create a new user
        const newUser = new User({ username, password: hashedPassword});
        await newUser.save();

        res.status(201).json({ message: 'User registered successfully' });
    } catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({ message: 'Error registering user', error });
    }
});


// Login a user
router.post('/login', async (req, res): Promise<any> => {
    const { username, password } = req.body;

    try {
        // Check if the user exists
        const user = await User.findOne({ username });
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        if (!user.password) {
            return res.status(400).json({ message: 'This user does not have a password. Try Google login.' });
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
            { expiresIn: '1h' }
        );

        res.status(200).json({ token, username: user.username });
    } catch (error) {
        res.status(500).json({ message: 'Error logging in', error });
    }
});


router.get("/google", passport.authenticate("google", { scope: ["profile", "email"] }));

router.get(
    "/google/callback",
    passport.authenticate("google", { session: false }),
    (req: any, res) => {
        const jwt = require("jsonwebtoken");
        const token = jwt.sign({ id: req.user._id, username: req.user.username  }, process.env.JWT_SECRET!, {
            expiresIn: "7d",
        });

        const redirectUrl = `http://localhost:5173/google-success?token=${token}&username=${req.user.username}`;
        res.redirect(redirectUrl);
    }
);



export default router;
