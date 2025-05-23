"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const mongoose_1 = __importDefault(require("mongoose"));
const ChatMessageSchema = new mongoose_1.default.Schema({
    sender: { type: String, enum: ['user', 'ai'], required: true },
    text: { type: String, required: true },
});
const ChatHistorySchema = new mongoose_1.default.Schema({
    username: { type: String, required: true, unique: true },
    messages: [ChatMessageSchema],
}, { timestamps: true });
exports.default = mongoose_1.default.model('ChatHistory', ChatHistorySchema);
