import { Route, BrowserRouter as Router, Routes } from "react-router-dom"
import Toast from "./components/toast/Toast"
import EditorPage from "./pages/EditorPage"
import HomePage from "./pages/HomePage"
import Login from "./pages/Login";
import Register from "./pages/Register";
import ProtectedRoute from "./components/ProtectedRoute";
import { useEffect } from "react" // Import the ProtectedRoute component
import GoogleSuccess from "./pages/GoogleSuccess";
import ProfileMenu from "@/components/common/ProfileMenu";
import { removeToken } from "@/utils/authUtils";


const getUserEmail = () => {
  return localStorage.getItem("username") || "User";
};

const App = () => {

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const token = params.get("token");
        const username = params.get("username");

        if (token && username) {
            localStorage.setItem("token", token);
            localStorage.setItem("username", username);
            window.history.replaceState(null, '', '/');
        }
    }, []);


    return (
        <>
            {window.location.pathname === "/" && (
                <div style={{ position: "fixed", top: 16, right: 16, zIndex: 1000 }}>
                    <ProfileMenu
                        email={getUserEmail()}
                        onLogout={() => {
                            removeToken();
                            localStorage.removeItem("username");
                            window.location.href = "/login";
                        }}
                    />
                </div>
            )}
            <Router>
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
            </Router>
            <Toast /> {/* Toast component from react-hot-toast */}

        </>
    )
}

export default App
