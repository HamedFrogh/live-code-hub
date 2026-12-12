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
const User_1 = __importDefault(require("../models/User"));
const authMiddleware_1 = require("../middleware/authMiddleware");
const router = express_1.default.Router();
// Load the saved files of the logged-in user.
// The username in the URL must match the user in the token, so nobody can read another user's files.
router.get('/files/:username', authMiddleware_1.authenticateToken, (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const authUsername = (0, authMiddleware_1.getAuthUsername)(req);
    if (req.params.username !== authUsername) {
        return res.status(403).json({ message: 'You can only load your own files.' });
    }
    try {
        const user = yield User_1.default.findOne({ username: authUsername });
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }
        res.status(200).json({ files: user.files || {} });
    }
    catch (error) {
        console.error('Error loading files:', error);
        res.status(500).json({ message: 'Failed to load files' });
    }
}));
exports.default = router;
