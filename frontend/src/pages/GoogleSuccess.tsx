import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

const GoogleSuccess = () => {
    const navigate = useNavigate();

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const token = params.get("token");
        const username = params.get("username");

        if (token && username) {
            localStorage.setItem("token", token);
            localStorage.setItem("username", username);
            navigate("/"); // ✅ redirect to your normal logged-in page
        } else {
            navigate("/login");
        }
    }, [navigate]);

    return <div>Logging you in...</div>;
};

export default GoogleSuccess;
