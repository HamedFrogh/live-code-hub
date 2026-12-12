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
const dotenv_1 = __importDefault(require("dotenv"));
const http_1 = __importDefault(require("http"));
const cors_1 = __importDefault(require("cors"));
const socket_1 = require("./types/socket");
const user_1 = require("./types/user");
const socket_io_1 = require("socket.io");
const path_1 = __importDefault(require("path"));
const winston_1 = __importDefault(require("winston"));
const gemini_1 = __importDefault(require("./routes/gemini"));
const authRoutes_1 = __importDefault(require("./routes/authRoutes"));
const mongoose_1 = __importDefault(require("mongoose"));
const User_1 = __importDefault(require("./models/User")); // ✅ path to your Mongoose model
const fileRoute_1 = __importDefault(require("./routes/fileRoute"));
const runRoute_1 = __importDefault(require("./routes/runRoute"));
const passport_1 = __importDefault(require("passport"));
require("./passportConfig");
const express_session_1 = __importDefault(require("express-session"));
const authMiddleware_1 = require("./middleware/authMiddleware");
const logger = winston_1.default.createLogger({
    level: "info",
    format: winston_1.default.format.combine(winston_1.default.format.timestamp(), winston_1.default.format.json()),
    transports: [
        new winston_1.default.transports.File({ filename: "logs/server.log" }),
        new winston_1.default.transports.Console(), // Logs to the console as well
    ],
});
exports.default = logger;
dotenv_1.default.config();
// Keep the server running if the database is unreachable (for example, a paused
// Atlas cluster) and keep retrying, instead of exiting and crashing the service.
const connectDB = (...args_1) => __awaiter(void 0, [...args_1], void 0, function* (attempt = 1) {
    try {
        yield mongoose_1.default.connect(process.env.MONGO_URI || '');
        console.log('MongoDB connected...');
    }
    catch (err) {
        const delay = Math.min(60000, 5000 * attempt);
        console.error(`MongoDB connection error (attempt ${attempt}), retrying in ${delay / 1000}s:`, err.message);
        setTimeout(() => connectDB(attempt + 1), delay);
    }
});
connectDB();
// Only allow simple ids as file keys, so they can't change the shape of the database query.
const isSafeId = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(id);
const app = (0, express_1.default)();
// 1 MB leaves room for running a file with its companion files.
app.use(express_1.default.json({ limit: "1mb" }));
app.use((0, cors_1.default)());
app.use(express_1.default.static(path_1.default.join(__dirname, "..", "public"))); // Serve static files
// Health check: reports whether the server and the database are up.
// The "Keep database awake" GitHub workflow calls this to stop Atlas pausing the cluster.
app.get('/api/health', (_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        if (mongoose_1.default.connection.readyState !== 1 || !mongoose_1.default.connection.db) {
            res.status(503).json({ status: 'error', database: 'disconnected' });
            return;
        }
        yield mongoose_1.default.connection.db.admin().ping();
        yield User_1.default.estimatedDocumentCount();
        res.status(200).json({ status: 'ok', database: 'connected' });
    }
    catch (err) {
        res.status(503).json({ status: 'error', database: 'error' });
    }
}));
app.use('/api/ai', gemini_1.default);
app.use('/api/user', fileRoute_1.default);
// Run code in many languages (see src/runner).
app.use('/api/run', runRoute_1.default);
app.use((0, express_session_1.default)({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
}));
app.use(passport_1.default.initialize());
app.use(passport_1.default.session());
app.use('/auth', authRoutes_1.default);
const server = http_1.default.createServer(app);
const io = new socket_io_1.Server(server, {
    cors: {
        origin: "*",
    },
    maxHttpBufferSize: 1e8,
    pingTimeout: 60000,
});
let userSocketMap = [];
// Function to get all users in a room
function getUsersInRoom(roomId) {
    return userSocketMap.filter((user) => user.roomId == roomId);
}
// Function to get room id by socket id
function getRoomId(socketId) {
    var _a;
    const roomId = (_a = userSocketMap.find((user) => user.socketId === socketId)) === null || _a === void 0 ? void 0 : _a.roomId;
    if (!roomId) {
        console.error("Room ID is undefined for socket ID:", socketId);
        return null;
    }
    return roomId;
}
function getUserBySocketId(socketId) {
    const user = userSocketMap.find((user) => user.socketId === socketId);
    if (!user) {
        console.error("User not found for socket ID:", socketId);
        return null;
    }
    return user;
}
io.on("connection", (socket) => {
    logger.info(`Client connected: ${socket.id}`);
    // Handle user actions
    socket.on(socket_1.SocketEvent.JOIN_REQUEST, (payload) => {
        var _a, _b;
        const { roomId, username, token } = payload || {};
        if (typeof roomId !== "string" || typeof username !== "string" || !roomId || !username) {
            return;
        }
        // Files are only saved for a user whose login token checks out.
        // A username sent by the browser alone is not trusted.
        socket.data.authUsername = (_b = (_a = (0, authMiddleware_1.verifyToken)(token)) === null || _a === void 0 ? void 0 : _a.username) !== null && _b !== void 0 ? _b : null;
        logger.info("Join-request received", { roomId, username, authenticated: !!socket.data.authUsername });
        // Drop entries left behind by connections that are already gone
        // (for example after a page reload), so the same name can join again.
        userSocketMap = userSocketMap.filter((u) => u.roomId !== roomId || u.username !== username || io.sockets.sockets.has(u.socketId));
        // Check is username exist in the room
        const isUsernameExist = getUsersInRoom(roomId).filter((u) => u.username === username && u.socketId !== socket.id);
        if (isUsernameExist.length > 0) {
            logger.warn("Username already exists in room", { roomId, username });
            io.to(socket.id).emit(socket_1.SocketEvent.USERNAME_EXISTS);
            return;
        }
        const user = {
            username,
            roomId,
            status: user_1.USER_CONNECTION_STATUS.ONLINE,
            cursorPosition: 0,
            typing: false,
            socketId: socket.id,
            currentFile: null,
        };
        userSocketMap = userSocketMap.filter((u) => u.socketId !== socket.id);
        userSocketMap.push(user);
        socket.join(roomId);
        logger.info("User joined room", { roomId, username });
        socket.broadcast.to(roomId).emit(socket_1.SocketEvent.USER_JOINED, { user });
        const users = getUsersInRoom(roomId);
        io.to(socket.id).emit(socket_1.SocketEvent.JOIN_ACCEPTED, { user, users });
        logger.info("Join-accepted emitted", { roomId, username, userCount: users.length });
    });
    socket.on("disconnecting", () => {
        const user = getUserBySocketId(socket.id);
        if (!user)
            return;
        logger.info("User disconnecting", { socketId: socket.id, roomId: user.roomId, username: user.username });
        const roomId = user.roomId;
        socket.broadcast
            .to(roomId)
            .emit(socket_1.SocketEvent.USER_DISCONNECTED, { user });
        userSocketMap = userSocketMap.filter((u) => u.socketId !== socket.id);
        socket.leave(roomId);
    });
    // Handle file actions
    socket.on(socket_1.SocketEvent.SYNC_FILE_STRUCTURE, ({ fileStructure, openFiles, activeFile, socketId }) => {
        io.to(socketId).emit(socket_1.SocketEvent.SYNC_FILE_STRUCTURE, {
            fileStructure,
            openFiles,
            activeFile,
        });
    });
    socket.on(socket_1.SocketEvent.DIRECTORY_CREATED, ({ parentDirId, newDirectory }) => {
        const roomId = getRoomId(socket.id);
        if (!roomId)
            return;
        logger.info("Directory created", { parentDirId, roomId });
        socket.broadcast.to(roomId).emit(socket_1.SocketEvent.DIRECTORY_CREATED, {
            parentDirId,
            newDirectory,
        });
    });
    socket.on(socket_1.SocketEvent.DIRECTORY_UPDATED, ({ dirId, children }) => {
        const roomId = getRoomId(socket.id);
        if (!roomId)
            return;
        logger.info("Directory updated", { dirId, roomId });
        socket.broadcast.to(roomId).emit(socket_1.SocketEvent.DIRECTORY_UPDATED, {
            dirId,
            children,
        });
    });
    socket.on(socket_1.SocketEvent.DIRECTORY_RENAMED, ({ dirId, newName }) => {
        const roomId = getRoomId(socket.id);
        if (!roomId)
            return;
        logger.info("Directory renamed", { dirId, newName, roomId });
        socket.broadcast.to(roomId).emit(socket_1.SocketEvent.DIRECTORY_RENAMED, {
            dirId,
            newName,
        });
    });
    socket.on(socket_1.SocketEvent.DIRECTORY_DELETED, ({ dirId }) => {
        const roomId = getRoomId(socket.id);
        if (!roomId)
            return;
        logger.info("Directory deleted", { dirId, roomId });
        socket.broadcast
            .to(roomId)
            .emit(socket_1.SocketEvent.DIRECTORY_DELETED, { dirId });
    });
    socket.on(socket_1.SocketEvent.FILE_CREATED, ({ parentDirId, newFile }) => {
        const roomId = getRoomId(socket.id);
        if (!roomId)
            return;
        logger.info("File created", { parentDirId, newFile, roomId });
        socket.broadcast
            .to(roomId)
            .emit(socket_1.SocketEvent.FILE_CREATED, { parentDirId, newFile });
    });
    socket.on(socket_1.SocketEvent.FILE_UPDATED, (_a) => __awaiter(void 0, [_a], void 0, function* ({ fileId, newContent, fileName }) {
        const roomId = getRoomId(socket.id);
        if (!roomId)
            return;
        socket.broadcast.to(roomId).emit(socket_1.SocketEvent.FILE_UPDATED, {
            fileId,
            newContent,
        });
        // Save to MongoDB if the user is logged in.
        // This runs on every edit, so it is not logged (the content can be large).
        const authUsername = socket.data.authUsername;
        if (authUsername && isSafeId(fileId) && typeof newContent === "string") {
            const update = { [`files.${fileId}.content`]: newContent };
            if (typeof fileName === "string" && fileName.trim()) {
                update[`files.${fileId}.name`] = fileName;
            }
            try {
                yield User_1.default.updateOne({ username: authUsername }, { $set: update });
            }
            catch (error) {
                logger.error("Failed to save file to DB", { fileId, error: error.message });
            }
        }
    }));
    socket.on(socket_1.SocketEvent.FILE_RENAMED, ({ fileId, newName }) => {
        const roomId = getRoomId(socket.id);
        if (!roomId)
            return;
        logger.info("File renamed", { fileId, newName, roomId });
        socket.broadcast.to(roomId).emit(socket_1.SocketEvent.FILE_RENAMED, {
            fileId,
            newName,
        });
        // Keep the saved copy's name in step, if this file was saved before.
        const authUsername = socket.data.authUsername;
        if (authUsername && isSafeId(fileId) && typeof newName === "string" && newName.trim()) {
            User_1.default.updateOne({ username: authUsername, [`files.${fileId}`]: { $exists: true } }, { $set: { [`files.${fileId}.name`]: newName } }).catch((error) => logger.error("Failed to rename file in DB", { fileId, error: error.message }));
        }
    });
    socket.on(socket_1.SocketEvent.FILE_DELETED, (_a) => __awaiter(void 0, [_a], void 0, function* ({ fileId }) {
        const roomId = getRoomId(socket.id);
        if (!roomId)
            return;
        logger.info("File deleted", { fileId, roomId });
        socket.broadcast.to(roomId).emit(socket_1.SocketEvent.FILE_DELETED, { fileId });
        // ✅ Also delete from MongoDB if user is authenticated
        const authUsername = socket.data.authUsername;
        if (authUsername && isSafeId(fileId)) {
            try {
                yield User_1.default.updateOne({ username: authUsername }, { $unset: { [`files.${fileId}`]: "" } });
                logger.info(`🗑️ File deleted from DB for user ${authUsername}`, { fileId });
            }
            catch (error) {
                logger.error("Failed to delete file from DB", { fileId, error: error.message });
            }
        }
    }));
    // Handle user status
    socket.on(socket_1.SocketEvent.USER_OFFLINE, ({ socketId }) => {
        userSocketMap = userSocketMap.map((user) => {
            if (user.socketId === socketId) {
                return Object.assign(Object.assign({}, user), { status: user_1.USER_CONNECTION_STATUS.OFFLINE });
            }
            return user;
        });
        const roomId = getRoomId(socketId);
        if (!roomId) {
            logger.warn("Room ID not found for offline user", { socketId });
            return;
        }
        logger.info("User went offline", { socketId, roomId });
        socket.broadcast.to(roomId).emit(socket_1.SocketEvent.USER_OFFLINE, { socketId });
    });
    socket.on(socket_1.SocketEvent.USER_ONLINE, ({ socketId }) => {
        userSocketMap = userSocketMap.map((user) => {
            if (user.socketId === socketId) {
                return Object.assign(Object.assign({}, user), { status: user_1.USER_CONNECTION_STATUS.ONLINE });
            }
            return user;
        });
        const roomId = getRoomId(socketId);
        if (!roomId) {
            logger.warn("Room ID not found for online user", { socketId });
            return;
        }
        logger.info("User came online", { socketId, roomId });
        socket.broadcast.to(roomId).emit(socket_1.SocketEvent.USER_ONLINE, { socketId });
    });
    // Handle chat actions
    socket.on(socket_1.SocketEvent.SEND_MESSAGE, ({ message }) => {
        const roomId = getRoomId(socket.id);
        if (!roomId)
            return;
        logger.info("Message sent", { roomId });
        socket.broadcast
            .to(roomId)
            .emit(socket_1.SocketEvent.RECEIVE_MESSAGE, { message });
    });
    // Handle cursor position
    socket.on(socket_1.SocketEvent.TYPING_START, ({ cursorPosition }) => {
        userSocketMap = userSocketMap.map((user) => {
            if (user.socketId === socket.id) {
                return Object.assign(Object.assign({}, user), { typing: true, cursorPosition });
            }
            return user;
        });
        const user = getUserBySocketId(socket.id);
        if (!user)
            return;
        const roomId = user.roomId;
        socket.broadcast.to(roomId).emit(socket_1.SocketEvent.TYPING_START, { user });
    });
    socket.on(socket_1.SocketEvent.TYPING_PAUSE, () => {
        userSocketMap = userSocketMap.map((user) => {
            if (user.socketId === socket.id) {
                return Object.assign(Object.assign({}, user), { typing: false });
            }
            return user;
        });
        const user = getUserBySocketId(socket.id);
        if (!user)
            return;
        const roomId = user.roomId;
        socket.broadcast.to(roomId).emit(socket_1.SocketEvent.TYPING_PAUSE, { user });
    });
    socket.on(socket_1.SocketEvent.REQUEST_DRAWING, () => {
        const roomId = getRoomId(socket.id);
        if (!roomId)
            return;
        logger.info("Drawing requested", { socketId: socket.id, roomId });
        socket.broadcast
            .to(roomId)
            .emit(socket_1.SocketEvent.REQUEST_DRAWING, { socketId: socket.id });
    });
    socket.on(socket_1.SocketEvent.SYNC_DRAWING, ({ drawingData, socketId }) => {
        socket.broadcast
            .to(socketId)
            .emit(socket_1.SocketEvent.SYNC_DRAWING, { drawingData });
    });
    socket.on(socket_1.SocketEvent.DRAWING_UPDATE, ({ snapshot }) => {
        const roomId = getRoomId(socket.id);
        if (!roomId)
            return;
        socket.broadcast.to(roomId).emit(socket_1.SocketEvent.DRAWING_UPDATE, {
            snapshot,
        });
    });
});
const PORT = process.env.PORT || 3000;
app.get("/", (req, res) => {
    // Send the index.html file
    res.sendFile(path_1.default.join(__dirname, "..", "public", "index.html"));
});
server.listen(PORT, () => {
    console.log(`Listening on port ${PORT}`);
});
