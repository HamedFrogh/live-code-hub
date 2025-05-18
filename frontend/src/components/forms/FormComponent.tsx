import { useAppContext } from "@/context/AppContext"
import { useSocket } from "@/context/SocketContext"
//import { SocketEvent } from "@/types/socket"
import { USER_STATUS } from "@/types/user"
import { ChangeEvent, FormEvent, useEffect, useRef } from "react"
import { toast } from "react-hot-toast"
import { useLocation, useNavigate } from "react-router-dom"
import { v4 as uuidv4 } from "uuid"
import logo from "@/assets/logo.svg"
import { useFileSystem } from "@/context/FileContext";
import { FileSystemItem } from "@/types/file";








const FormComponent = () => {
    const location = useLocation()
    const { currentUser, setCurrentUser, status, setStatus } = useAppContext()
    const { socket, emitJoinRequest } = useSocket()

    const usernameRef = useRef<HTMLInputElement | null>(null)
    const navigate = useNavigate()

    const createNewRoomId = () => {
        setCurrentUser({ ...currentUser, roomId: uuidv4() })
        toast.success("Created a new Room Id")
        usernameRef.current?.focus()
    }

    const handleInputChanges = (e: ChangeEvent<HTMLInputElement>) => {
        const name = e.target.name
        const value = e.target.value
        setCurrentUser({ ...currentUser, [name]: value })
    }

    const validateForm = () => {
        if (currentUser.username.trim().length === 0) {
            toast.error("Enter your username")
            return false
        } else if (currentUser.roomId.trim().length === 0) {
            toast.error("Enter a room id")
            return false
        } else if (currentUser.roomId.trim().length < 5) {
            toast.error("ROOM Id must be at least 5 characters long")
            return false
        } else if (currentUser.username.trim().length < 3) {
            toast.error("Username must be at least 3 characters long")
            return false
        }
        return true
    }



    const joinRoom = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        if (status === USER_STATUS.ATTEMPTING_JOIN) return
        if (!validateForm()) return
        toast.loading("Joining room...")
        setStatus(USER_STATUS.ATTEMPTING_JOIN)

        console.log("⬆️ Sending to emitJoinRequest:", {
            roomId: currentUser.roomId,
            username: currentUser.username,
            token: localStorage.getItem("token")
        });
        console.log("📤 Calling emitJoinRequest...");
        emitJoinRequest(currentUser.roomId, currentUser.username); // ✅ Uses your decoded logic





    }
    const { setOpenFiles, setActiveFile, setFileStructure } = useFileSystem();

    useEffect(() => {

        const fetchSavedFiles = async () => {
            const authUsername = localStorage.getItem("token")
                ? JSON.parse(atob(localStorage.getItem("token")!.split('.')[1])).username
                : null;

            if (!authUsername) return;

            try {
                const res = await fetch(`${import.meta.env.VITE_BACKEND_URL}/api/user/files/${authUsername}`);
                const data = await res.json();

                const openFiles: FileSystemItem[] = Object.entries(data.files || {}).map(
                    ([id, file]) => {
                        const { name, content } = file as { name: string; content: string };
                        return {
                            id,
                            name: name || `Untitled-${id.slice(0, 4)}`, // ✅ actual filename with extension
                            type: "file" as const,
                            content: content || "",
                        };
                    }
                );

                if (openFiles.length > 0) {
                    setOpenFiles(openFiles);
                    setActiveFile(openFiles[0]);
                    setFileStructure({
                        id: "root",
                        name: "Root",
                        type: "directory",
                        isOpen: true,
                        children: openFiles,
                    });

                }
            } catch (err) {
                console.error("❌ Failed to fetch saved files:", err);
            }
        };

        fetchSavedFiles();
    }, []);

    useEffect(() => {
        if (currentUser.roomId.length > 0) return
        if (location.state?.roomId) {
            setCurrentUser({ ...currentUser, roomId: location.state.roomId })
            if (currentUser.username.length === 0) {
                toast.success("Enter your username")
            }
        }
    }, [currentUser, location.state?.roomId, setCurrentUser])

    useEffect(() => {
        if (status === USER_STATUS.DISCONNECTED && !socket.connected) {
            socket.connect()
            return
        }

        const isRedirect = sessionStorage.getItem("redirect") || false

        if (status === USER_STATUS.JOINED && !isRedirect) {
            const username = currentUser.username
            sessionStorage.setItem("redirect", "true")
            navigate(`/editor/${currentUser.roomId}`, {
                state: {
                    username,
                },
            })
        } else if (status === USER_STATUS.JOINED && isRedirect) {
            sessionStorage.removeItem("redirect")
            setStatus(USER_STATUS.DISCONNECTED)
            socket.disconnect()
            socket.connect()
        }
    }, [currentUser, location.state?.redirect, navigate, setStatus, socket, status])

    return (
        <div className="flex w-full max-w-[500px] flex-col items-center justify-center gap-4 p-4 sm:w-[500px] sm:p-8">
            <img src={logo} alt="Logo" className="w-full"/>
            <form onSubmit={joinRoom} className="flex w-full flex-col gap-4">
                <input
                    type="text"
                    name="roomId"
                    placeholder="Room Id"
                    className="w-full rounded-md border border-gray-500 bg-darkHover px-3 py-3 focus:outline-none"
                    onChange={handleInputChanges}
                    value={currentUser.roomId}
                />
                <input
                    type="text"
                    name="username"
                    placeholder="Username"
                    className="w-full rounded-md border border-gray-500 bg-darkHover px-3 py-3 focus:outline-none"
                    onChange={handleInputChanges}
                    value={currentUser.username}
                    ref={usernameRef}
                />
                <button
                    type="submit"
                    className="mt-2 w-full rounded-md bg-primary px-8 py-3 text-lg font-semibold text-black"
                >
                    Join
                </button>
            </form>
            <button
                className="cursor-pointer select-none underline"
                onClick={createNewRoomId}
            >
                Generate Unique Room Id
            </button>
        </div>
    )
}

export default FormComponent
