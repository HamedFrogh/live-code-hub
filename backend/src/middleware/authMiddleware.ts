import jwt from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';
import { JwtPayload } from '../types/user';

// Returns the token's payload, or null when the token is missing, expired or invalid.
export const verifyToken = (token?: string | null): JwtPayload | null => {
    const secret = process.env.JWT_SECRET;
    if (!token || !secret) return null;
    try {
        const decoded = jwt.verify(token, secret) as JwtPayload;
        return decoded?.username ? decoded : null;
    } catch {
        return null;
    }
};

export const authenticateToken = (req: Request, res: Response, next: NextFunction): void => {
    const token = req.headers['authorization']?.split(' ')[1];

    if (!token) {
        res.status(401).json({ message: 'Please log in to continue.' });
        return;
    }

    const decoded = verifyToken(token);
    if (!decoded) {
        res.status(401).json({ message: 'Your session has expired. Please log in again.' });
        return;
    }

    (req as any).user = decoded;
    next();
};

// The username of the logged-in user, set by authenticateToken.
export const getAuthUsername = (req: Request): string => (req as any).user.username as string;
