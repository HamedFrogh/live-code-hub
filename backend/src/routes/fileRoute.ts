import express from 'express';
import User from '../models/User';
import { authenticateToken, getAuthUsername } from '../middleware/authMiddleware';

const router = express.Router();

// Load the saved files of the logged-in user.
// The username in the URL must match the user in the token, so nobody can read another user's files.
router.get('/files/:username', authenticateToken, async (req, res): Promise<any> => {
    const authUsername = getAuthUsername(req);

    if (req.params.username !== authUsername) {
        return res.status(403).json({ message: 'You can only load your own files.' });
    }

    try {
        const user = await User.findOne({ username: authUsername });

        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        res.status(200).json({ files: user.files || {} });
    } catch (error) {
        console.error('Error loading files:', error);
        res.status(500).json({ message: 'Failed to load files' });
    }
});

export default router;
