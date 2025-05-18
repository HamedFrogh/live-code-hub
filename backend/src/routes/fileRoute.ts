import express from 'express';
import User from '../models/User';

const router = express.Router();

// Load files for a specific user
router.get('/files/:username', async (req, res): Promise<any> => {
    const { username } = req.params;

    try {
        const user = await User.findOne({ username });

        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        res.status(200).json({ files: user.files || {} });
    } catch (error) {
        console.error('Error loading files:', error);
        res.status(500).json({ message: 'Failed to load files', error });
    }
});

export default router;
