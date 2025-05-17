import mongoose from 'mongoose';

const ChatMessageSchema = new mongoose.Schema({
    sender: { type: String, enum: ['user', 'ai'], required: true },
    text: { type: String, required: true },
});

const ChatHistorySchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true },
    messages: [ChatMessageSchema],
}, { timestamps: true });

export default mongoose.model('ChatHistory', ChatHistorySchema);
