import express, { Response, Request } from "express"
import dotenv from "dotenv"
import http from "http"
import cors from "cors"
import { SocketEvent, SocketId } from "./types/socket"
import { USER_CONNECTION_STATUS, User } from "./types/user"
import { Server } from "socket.io"
import path from "path"
import winston from "winston";
import geminiRoutes from './routes/gemini';
import authRoutes from './routes/authRoutes';
import mongoose from "mongoose";
import UserModel from './models/User'; // ✅ path to your Mongoose model
import fileRoutes from './routes/fileRoute';
import runRoutes from './routes/runRoute';
import passport from "passport";
import './passportConfig';
import session from "express-session";
import { verifyToken } from "./middleware/authMiddleware";




const logger = winston.createLogger({
    level: "info",
    format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
    ),
    transports: [
        new winston.transports.File({ filename: "logs/server.log" }),
        new winston.transports.Console(), // Logs to the console as well
    ],
});

export default logger;

dotenv.config()

// Keep the server running if the database is unreachable (for example, a paused
// Atlas cluster) and keep retrying, instead of exiting and crashing the service.
const connectDB = async (attempt = 1): Promise<void> => {
	try {
		await mongoose.connect(process.env.MONGO_URI || '');
		console.log('MongoDB connected...');
	} catch (err) {
		const delay = Math.min(60000, 5000 * attempt);
		console.error(`MongoDB connection error (attempt ${attempt}), retrying in ${delay / 1000}s:`, (err as Error).message);
		setTimeout(() => connectDB(attempt + 1), delay);
	}
};

connectDB();

// Only allow simple ids as file keys, so they can't change the shape of the database query.
const isSafeId = (id: unknown): id is string =>
	typeof id === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(id);

const app = express()

// 1 MB leaves room for running a file with its companion files.
app.use(express.json({ limit: "1mb" }))

app.use(cors())

app.use(express.static(path.join(__dirname, "..", "public"))) // Serve static files

// Health check: reports whether the server and the database are up.
// The "Keep database awake" GitHub workflow calls this to stop Atlas pausing the cluster.
app.get('/api/health', async (_req: Request, res: Response) => {
	try {
		if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
			res.status(503).json({ status: 'error', database: 'disconnected' });
			return;
		}
		await mongoose.connection.db.admin().ping();
		await UserModel.estimatedDocumentCount();
		res.status(200).json({ status: 'ok', database: 'connected' });
	} catch (err) {
		res.status(503).json({ status: 'error', database: 'error' });
	}
});

app.use('/api/ai', geminiRoutes);



app.use('/api/user', fileRoutes);

// Run code in many languages (see src/runner).
app.use('/api/run', runRoutes);

app.use(session({
	secret: process.env.SESSION_SECRET!,
	resave: false,
	saveUninitialized: false,
}));

app.use(passport.initialize());
app.use(passport.session());

app.use('/auth', authRoutes);


const server = http.createServer(app)
const io = new Server(server, {
	cors: {
		origin: "*",
	},
	maxHttpBufferSize: 1e8,
	pingTimeout: 60000,
})

let userSocketMap: User[] = []

// Function to get all users in a room
function getUsersInRoom(roomId: string): User[] {
	return userSocketMap.filter((user) => user.roomId == roomId)
}

// Function to get room id by socket id
function getRoomId(socketId: SocketId): string | null {
	const roomId = userSocketMap.find(
		(user) => user.socketId === socketId
	)?.roomId

	if (!roomId) {
		console.error("Room ID is undefined for socket ID:", socketId)
		return null
	}
	return roomId
}

function getUserBySocketId(socketId: SocketId): User | null {
	const user = userSocketMap.find((user) => user.socketId === socketId)
	if (!user) {
		console.error("User not found for socket ID:", socketId)
		return null
	}
	return user
}



io.on("connection", (socket) => {
	logger.info(`Client connected: ${socket.id}`);

	
	// Handle user actions
	socket.on(SocketEvent.JOIN_REQUEST, (payload) => {
		const { roomId, username, token } = payload || {};
		if (typeof roomId !== "string" || typeof username !== "string" || !roomId || !username) {
			return;
		}

		// Files are only saved for a user whose login token checks out.
		// A username sent by the browser alone is not trusted.
		socket.data.authUsername = verifyToken(token)?.username ?? null;
		logger.info("Join-request received", { roomId, username, authenticated: !!socket.data.authUsername });

		// Drop entries left behind by connections that are already gone
		// (for example after a page reload), so the same name can join again.
		userSocketMap = userSocketMap.filter(
			(u) => u.roomId !== roomId || u.username !== username || io.sockets.sockets.has(u.socketId)
		)

		// Check is username exist in the room
		const isUsernameExist = getUsersInRoom(roomId).filter(
			(u) => u.username === username && u.socketId !== socket.id
		)
		if (isUsernameExist.length > 0) {
			logger.warn("Username already exists in room", { roomId, username });


			io.to(socket.id).emit(SocketEvent.USERNAME_EXISTS)
			return
		}

		const user = {
			username,
			roomId,
			status: USER_CONNECTION_STATUS.ONLINE,
			cursorPosition: 0,
			typing: false,
			socketId: socket.id,
			currentFile: null,
		}
		userSocketMap = userSocketMap.filter((u) => u.socketId !== socket.id)
		userSocketMap.push(user)
		socket.join(roomId)
		
		logger.info("User joined room", { roomId, username });


		socket.broadcast.to(roomId).emit(SocketEvent.USER_JOINED, { user })
		const users = getUsersInRoom(roomId)
		io.to(socket.id).emit(SocketEvent.JOIN_ACCEPTED, { user, users })

		logger.info("Join-accepted emitted", { roomId, username, userCount: users.length });


	})

	socket.on("disconnecting", () => {
		const user = getUserBySocketId(socket.id)
		if (!user) return

		logger.info("User disconnecting", { socketId: socket.id, roomId: user.roomId, username: user.username });


		const roomId = user.roomId
		socket.broadcast
			.to(roomId)
			.emit(SocketEvent.USER_DISCONNECTED, { user })
		userSocketMap = userSocketMap.filter((u) => u.socketId !== socket.id)
		socket.leave(roomId)
	})

	// Handle file actions
	socket.on(
		SocketEvent.SYNC_FILE_STRUCTURE,
		({ fileStructure, openFiles, activeFile, socketId }) => {
			io.to(socketId).emit(SocketEvent.SYNC_FILE_STRUCTURE, {
				fileStructure,
				openFiles,
				activeFile,
			})
		}
	)

	socket.on(
		SocketEvent.DIRECTORY_CREATED,
		({ parentDirId, newDirectory }) => {
			const roomId = getRoomId(socket.id)
			if (!roomId) return

			logger.info("Directory created", { parentDirId, roomId });


			socket.broadcast.to(roomId).emit(SocketEvent.DIRECTORY_CREATED, {
				parentDirId,
				newDirectory,
			})
		}
	)

	socket.on(SocketEvent.DIRECTORY_UPDATED, ({ dirId, children }) => {
		const roomId = getRoomId(socket.id)
		if (!roomId) return

		logger.info("Directory updated", { dirId, roomId });


		socket.broadcast.to(roomId).emit(SocketEvent.DIRECTORY_UPDATED, {
			dirId,
			children,
		})
	})

	socket.on(SocketEvent.DIRECTORY_RENAMED, ({ dirId, newName }) => {
		const roomId = getRoomId(socket.id)
		if (!roomId) return

		logger.info("Directory renamed", { dirId, newName, roomId });


		socket.broadcast.to(roomId).emit(SocketEvent.DIRECTORY_RENAMED, {
			dirId,
			newName,
		})
	})

	socket.on(SocketEvent.DIRECTORY_DELETED, ({ dirId }) => {
		const roomId = getRoomId(socket.id)
		if (!roomId) return

		logger.info("Directory deleted", { dirId, roomId });


		socket.broadcast
			.to(roomId)
			.emit(SocketEvent.DIRECTORY_DELETED, { dirId })
	})

	socket.on(SocketEvent.FILE_CREATED, ({ parentDirId, newFile }) => {
		const roomId = getRoomId(socket.id)
		if (!roomId) return

		logger.info("File created", { parentDirId, newFile, roomId });

		socket.broadcast
			.to(roomId)
			.emit(SocketEvent.FILE_CREATED, { parentDirId, newFile })
	})

	socket.on(SocketEvent.FILE_UPDATED, async ({ fileId, newContent, fileName }) => {
		const roomId = getRoomId(socket.id)
		if (!roomId) return

		socket.broadcast.to(roomId).emit(SocketEvent.FILE_UPDATED, {
			fileId,
			newContent,
		})

		// Save to MongoDB if the user is logged in.
		// This runs on every edit, so it is not logged (the content can be large).
		const authUsername = socket.data.authUsername;
		if (authUsername && isSafeId(fileId) && typeof newContent === "string") {
			const update: Record<string, string> = { [`files.${fileId}.content`]: newContent };
			if (typeof fileName === "string" && fileName.trim()) {
				update[`files.${fileId}.name`] = fileName;
			}
			try {
				await UserModel.updateOne({ username: authUsername }, { $set: update });
			} catch (error) {
				logger.error("Failed to save file to DB", { fileId, error: (error as Error).message });
			}
		}
	})

	socket.on(SocketEvent.FILE_RENAMED, ({ fileId, newName }) => {
		const roomId = getRoomId(socket.id)
		if (!roomId) return

		logger.info("File renamed", { fileId, newName, roomId });


		socket.broadcast.to(roomId).emit(SocketEvent.FILE_RENAMED, {
			fileId,
			newName,
		})

		// Keep the saved copy's name in step, if this file was saved before.
		const authUsername = socket.data.authUsername
		if (authUsername && isSafeId(fileId) && typeof newName === "string" && newName.trim()) {
			UserModel.updateOne(
				{ username: authUsername, [`files.${fileId}`]: { $exists: true } },
				{ $set: { [`files.${fileId}.name`]: newName } }
			).catch((error) =>
				logger.error("Failed to rename file in DB", { fileId, error: (error as Error).message })
			)
		}
	})

	socket.on(SocketEvent.FILE_DELETED, async ({ fileId }) => {
		const roomId = getRoomId(socket.id)
		if (!roomId) return

		logger.info("File deleted", { fileId, roomId });


		socket.broadcast.to(roomId).emit(SocketEvent.FILE_DELETED, { fileId })

		// ✅ Also delete from MongoDB if user is authenticated
		const authUsername = socket.data.authUsername
		if (authUsername && isSafeId(fileId)) {
			try {
				await UserModel.updateOne(
					{ username: authUsername },
					{ $unset: { [`files.${fileId}`]: "" } }
				)
				logger.info(`🗑️ File deleted from DB for user ${authUsername}`, { fileId })
			} catch (error) {
				logger.error("Failed to delete file from DB", { fileId, error: (error as Error).message })
			}
		}
	})

	// Handle user status
	socket.on(SocketEvent.USER_OFFLINE, ({ socketId }) => {
		userSocketMap = userSocketMap.map((user) => {
			if (user.socketId === socketId) {
				return { ...user, status: USER_CONNECTION_STATUS.OFFLINE }
			}
			return user
		})
		const roomId = getRoomId(socketId)
		if (!roomId) {
			logger.warn("Room ID not found for offline user", { socketId });
			return;
		}

		logger.info("User went offline", { socketId, roomId });

		socket.broadcast.to(roomId).emit(SocketEvent.USER_OFFLINE, { socketId })
	})

	socket.on(SocketEvent.USER_ONLINE, ({ socketId }) => {
		userSocketMap = userSocketMap.map((user) => {
			if (user.socketId === socketId) {
				return { ...user, status: USER_CONNECTION_STATUS.ONLINE }
			}
			return user
		})
		const roomId = getRoomId(socketId)
		if (!roomId) {

			logger.warn("Room ID not found for online user", { socketId });

			return;
		}

		logger.info("User came online", { socketId, roomId });


		socket.broadcast.to(roomId).emit(SocketEvent.USER_ONLINE, { socketId })
	})

	// Handle chat actions
	socket.on(SocketEvent.SEND_MESSAGE, ({ message }) => {
		const roomId = getRoomId(socket.id)
		if (!roomId) return

		logger.info("Message sent", { roomId });


		socket.broadcast
			.to(roomId)
			.emit(SocketEvent.RECEIVE_MESSAGE, { message })
	})

	// Handle cursor position
	socket.on(SocketEvent.TYPING_START, ({ cursorPosition }) => {
		userSocketMap = userSocketMap.map((user) => {
			if (user.socketId === socket.id) {
				return { ...user, typing: true, cursorPosition }
			}
			return user
		})
		const user = getUserBySocketId(socket.id)
		if (!user) return
		const roomId = user.roomId

		socket.broadcast.to(roomId).emit(SocketEvent.TYPING_START, { user })
	})

	socket.on(SocketEvent.TYPING_PAUSE, () => {
		userSocketMap = userSocketMap.map((user) => {
			if (user.socketId === socket.id) {
				return { ...user, typing: false }
			}
			return user
		})
		const user = getUserBySocketId(socket.id)
		if (!user) return
		const roomId = user.roomId

		socket.broadcast.to(roomId).emit(SocketEvent.TYPING_PAUSE, { user })
	})

	socket.on(SocketEvent.REQUEST_DRAWING, () => {
		const roomId = getRoomId(socket.id)
		if (!roomId) return

		logger.info("Drawing requested", { socketId: socket.id, roomId });


		socket.broadcast
			.to(roomId)
			.emit(SocketEvent.REQUEST_DRAWING, { socketId: socket.id })
	})

	socket.on(SocketEvent.SYNC_DRAWING, ({ drawingData, socketId }) => {
		socket.broadcast
			.to(socketId)
			.emit(SocketEvent.SYNC_DRAWING, { drawingData })
	})

	socket.on(SocketEvent.DRAWING_UPDATE, ({ snapshot }) => {
		const roomId = getRoomId(socket.id)
		if (!roomId) return

		socket.broadcast.to(roomId).emit(SocketEvent.DRAWING_UPDATE, {
			snapshot,
		})
	})

})

const PORT = process.env.PORT || 3000


app.get("/", (req: Request, res: Response) => {
	// Send the index.html file
	res.sendFile(path.join(__dirname, "..", "public", "index.html"))
})

server.listen(PORT, () => {
	console.log(`Listening on port ${PORT}`)
})
