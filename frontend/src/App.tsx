import { Route, BrowserRouter as Router, Routes, useLocation } from "react-router-dom"
import Toast from "./components/toast/Toast"
import EditorPage from "./pages/EditorPage"
import HomePage from "./pages/HomePage"
import Login from "./pages/Login";
import Register from "./pages/Register";
import ProtectedRoute from "./components/ProtectedRoute";
import { useEffect, useState } from "react" // Import the ProtectedRoute component
import GoogleSuccess from "./pages/GoogleSuccess";
import ProfileMenu from "@/components/common/ProfileMenu";
import { removeToken } from "@/utils/authUtils";


const InnerApp = () => {
    const [userEmail, setUserEmail] = useState(() => localStorage.getItem("username") || "User");
    const location = useLocation();

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const token = params.get("token");
        const username = params.get("username");

        if (token && username) {
            localStorage.setItem("token", token);
            localStorage.setItem("username", username);
            setUserEmail(username); // update state immediately
            window.history.replaceState(null, '', '/');
        }

        // Listen for localStorage changes (e.g., after login)
        const onStorage = () => {
            setUserEmail(localStorage.getItem("username") || "User");
        };
        window.addEventListener("storage", onStorage);
        return () => window.removeEventListener("storage", onStorage);
    }, []);

    // Update userEmail when navigating to join room page ("/")
    useEffect(() => {
        if (location.pathname === "/") {
            setUserEmail(localStorage.getItem("username") || "User");
        }
    }, [location.pathname]);

    // Only show on join room page (HomePage, path is exactly "/")
    const showProfileMenu = location.pathname === "/";

    return (
        <>
            {showProfileMenu && (
                <div style={{ position: "fixed", top: 16, right: 16, zIndex: 1000 }}>
                    <ProfileMenu
                        email={userEmail}
                        onLogout={() => {
                            removeToken();
                            localStorage.removeItem("username");
                            setUserEmail("User");
                            window.location.href = "/login";
                        }}
                    />
                </div>
            )}
            <Routes>
                {/* Public Routes */}
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="/google-success" element={<GoogleSuccess />} />

                {/* Protected Route for the Editor */}
                <Route
                    path="/"
                    element={
                        <ProtectedRoute>
                            <HomePage />
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/editor/:roomId"
                    element={
                        <ProtectedRoute>
                            <EditorPage />
                        </ProtectedRoute>
                    }
                />
            </Routes>
            <Toast /> {/* Toast component from react-hot-toast */}
        </>
    )
}

const App = () => (
    <Router>
        <InnerApp />
    </Router>
)

export default App
