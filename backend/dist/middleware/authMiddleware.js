"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAuthUsername = exports.authenticateToken = exports.verifyToken = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
// Returns the token's payload, or null when the token is missing, expired or invalid.
const verifyToken = (token) => {
    const secret = process.env.JWT_SECRET;
    if (!token || !secret)
        return null;
    try {
        const decoded = jsonwebtoken_1.default.verify(token, secret);
        return (decoded === null || decoded === void 0 ? void 0 : decoded.username) ? decoded : null;
    }
    catch (_a) {
        return null;
    }
};
exports.verifyToken = verifyToken;
const authenticateToken = (req, res, next) => {
    var _a;
    const token = (_a = req.headers['authorization']) === null || _a === void 0 ? void 0 : _a.split(' ')[1];
    if (!token) {
        res.status(401).json({ message: 'Please log in to continue.' });
        return;
    }
    const decoded = (0, exports.verifyToken)(token);
    if (!decoded) {
        res.status(401).json({ message: 'Your session has expired. Please log in again.' });
        return;
    }
    req.user = decoded;
    next();
};
exports.authenticateToken = authenticateToken;
// The username of the logged-in user, set by authenticateToken.
const getAuthUsername = (req) => req.user.username;
exports.getAuthUsername = getAuthUsername;
