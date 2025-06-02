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
import {ConnectionOptions} from "node:tls";
import UserModel from './models/User'; // ✅ path to your Mongoose model
import fileRoutes from './routes/fileRoute';
import passport from "passport";
import './passportConfig';
import session from "express-session";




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

const connectDB = async () => {
	try {
		await mongoose.connect(process.env.MONGO_URI || '', {
			useNewUrlParser: true,
			useUnifiedTopology: true,
		} as ConnectionOptions);
		console.log('MongoDB connected...');
	} catch (err) {
		console.error('MongoDB connection error:', err);
		process.exit(1);
	}
};

connectDB();

const app = express()

app.use(express.json())

app.use(cors())

app.use(express.static(path.join(__dirname, "public"))) // Serve static files

app.use('/api/ai', geminiRoutes);



app.use('/api/user', fileRoutes);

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
		console.log("🔥 Full payload received from client:", payload);

		const { roomId, username, authUsername } = payload;
		console.log("Authenticated user:", authUsername);
		socket.data.authUsername = authUsername;
		// Log the received data for debugging
		logger.info("Join-request received", { roomId, username });

		
		// Check is username exist in the room
		const isUsernameExist = getUsersInRoom(roomId).filter(
			(u) => u.username === username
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
		userSocketMap.push(user)
		socket.join(roomId)
		
		logger.info("User joined room", { roomId, username });


		socket.broadcast.to(roomId).emit(SocketEvent.USER_JOINED, { user })
		const users = getUsersInRoom(roomId)
		io.to(socket.id).emit(SocketEvent.JOIN_ACCEPTED, { user, users })

        logger.info("Join-accepted emitted", { user, users });


	})

	socket.on("disconnecting", () => {
		const user = getUserBySocketId(socket.id)
		if (!user) return

		logger.info("User disconnecting", { socketId: socket.id, user });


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

			logger.info("Directory created", { parentDirId, newDirectory, roomId });


			socket.broadcast.to(roomId).emit(SocketEvent.DIRECTORY_CREATED, {
				parentDirId,
				newDirectory,
			})
		}
	)

	socket.on(SocketEvent.DIRECTORY_UPDATED, ({ dirId, children }) => {
		const roomId = getRoomId(socket.id)
		if (!roomId) return

		logger.info("Directory updated", { dirId, children, roomId });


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

		logger.info("File updated", { fileId, newContent, roomId });


		socket.broadcast.to(roomId).emit(SocketEvent.FILE_UPDATED, {
			fileId,
			newContent,
		})

		// ✅ Save to MongoDB if user is authenticated
		const authUsername = socket.data.authUsername;
		if (authUsername) {
			try {
				await UserModel.updateOne(
					{ username: authUsername },
					{ $set: { [`files.${fileId}`]: { content: newContent, name: fileName } } },
					{ upsert: true }
				);
				logger.info(`✅ File saved for ${authUsername}: ${fileName}`);
				logger.info(`File saved to DB for user ${authUsername}`, { fileId });
			} catch (error) {
				logger.error("❌ Failed to save file to DB", { error });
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
	})

	socket.on(SocketEvent.FILE_DELETED, async ({ fileId }) => {
		const roomId = getRoomId(socket.id)
		if (!roomId) return

		logger.info("File deleted", { fileId, roomId });


		socket.broadcast.to(roomId).emit(SocketEvent.FILE_DELETED, { fileId })

		// ✅ Also delete from MongoDB if user is authenticated
		const authUsername = socket.data.authUsername
		if (authUsername) {
			try {
				await UserModel.updateOne(
					{ username: authUsername },
					{ $unset: { [`files.${fileId}`]: "" } }
				)
				logger.info(`🗑️ File deleted from DB for user ${authUsername}`, { fileId })
			} catch (error) {
				logger.error("❌ Failed to delete file from DB", { error })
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

		logger.info("Message sent", { roomId, message });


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

		logger.info("User typing started", { user, cursorPosition });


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

		logger.info("User typing paused", { user });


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
		logger.info("Drawing synchronized", { socketId, drawingData });


		socket.broadcast
			.to(socketId)
			.emit(SocketEvent.SYNC_DRAWING, { drawingData })
	})

	socket.on(SocketEvent.DRAWING_UPDATE, ({ snapshot }) => {
		const roomId = getRoomId(socket.id)
		if (!roomId) return

		logger.info("Drawing updated", { roomId, snapshot });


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
