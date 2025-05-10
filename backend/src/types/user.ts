enum USER_CONNECTION_STATUS {
	OFFLINE = "offline",
	ONLINE = "online",
}

interface User {
	username: string
	roomId: string
	status: USER_CONNECTION_STATUS
	cursorPosition: number
	typing: boolean
	currentFile: string | null
	socketId: string
}

export interface JwtPayload {
	id: string;       // User ID from the database
	username: string; // Username of the user
}


export { USER_CONNECTION_STATUS, User }
