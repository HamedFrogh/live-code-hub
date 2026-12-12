import { isTokenExpired } from '@/utils/authUtils';
import * as React from 'react';
import axios, { AxiosError } from "axios"
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CssBaseline from '@mui/material/CssBaseline';
import Divider from '@mui/material/Divider';
import FormLabel from '@mui/material/FormLabel';
import FormControl from '@mui/material/FormControl';
import Link from '@mui/material/Link';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Stack from '@mui/material/Stack';
import MuiCard from '@mui/material/Card';
import { styled } from '@mui/material/styles';
import AppTheme from '../theme/AppTheme';
import ColorModeSelect from '../theme/ColorModeSelect';
import { GoogleIcon, FacebookIcon } from '../components/CustomIcons';
import { useEffect, useState } from "react"
import { useNavigate } from 'react-router-dom';
import { Modal } from "@mui/material"


const Card = styled(MuiCard)(({ theme }) => ({
    display: 'flex',
    flexDirection: 'column',
    alignSelf: 'center',
    width: '100%',
    padding: theme.spacing(4),
    gap: theme.spacing(2),
    margin: 'auto',
    [theme.breakpoints.up('sm')]: {
        maxWidth: '450px',
    },
    boxShadow:
        'hsla(220, 30%, 5%, 0.05) 0px 5px 15px 0px, hsla(220, 25%, 10%, 0.05) 0px 15px 35px -5px',
    ...theme.applyStyles('dark', {
        boxShadow:
            'hsla(220, 30%, 5%, 0.5) 0px 5px 15px 0px, hsla(220, 25%, 10%, 0.08) 0px 15px 35px -5px',
    }),
}));

const SignInContainer = styled(Stack)(({ theme }) => ({
    height: 'calc((1 - var(--template-frame-height, 0)) * 100dvh)',
    minHeight: '100%',
    padding: theme.spacing(2),
    [theme.breakpoints.up('sm')]: {
        padding: theme.spacing(4),
    },
    '&::before': {
        content: '""',
        display: 'block',
        position: 'absolute',
        zIndex: -1,
        inset: 0,
        backgroundImage:
            'radial-gradient(ellipse at 50% 50%, hsl(210, 100%, 97%), hsl(0, 0%, 100%))',
        backgroundRepeat: 'no-repeat',
        ...theme.applyStyles('dark', {
            backgroundImage:
                'radial-gradient(at 50% 50%, hsla(210, 100%, 16%, 0.5), hsl(220, 30%, 5%))',
        }),
    },
}));

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL;

export default function Login(props: { disableCustomTheme?: boolean }) {
    const [email, setEmail] = React.useState('');
    const [password, setPassword] = React.useState('');
    const [error, setError] = React.useState('');
    const navigate = useNavigate();
    const [popupMessage, setPopupMessage] = useState<string | null>(null);
    const [open, setOpen] = useState(false);


    useEffect(() => {
        const token = localStorage.getItem('token');
        if (token && !isTokenExpired(token)) {
            navigate('/'); // Redirect to home or dashboard
        }
    }, [navigate]);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const error = params.get("error");
        const info = params.get("info");

        // Google sign-in and sign-up both log you in (creating the account if
        // needed), so only these failures can bring you back here.
        if (error === "email_in_use") {
            setPopupMessage("An account with this email already exists. Please sign in with your username and password.");
            setOpen(true);
        }

        if (error === "google_failed") {
            setPopupMessage("Google sign-in didn't work. Please try again.");
            setOpen(true);
        }

        // Older links from before Google sign-up logged you in directly.
        if (error === "not_registered" || error === "already_registered" || info === "signup_success") {
            setPopupMessage("Please continue with Google again. It will sign you in, and create your account if you don't have one yet.");
            setOpen(true);
        }
    }, [location.search]);

    const handleClose = () => {
        setOpen(false);
        // Optionally remove query from URL
        navigate("/login", { replace: true });
    };


    const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault()

        // if (!email || !/\S+@\S+\.\S+/.test(email)) {
        //     setError('Please enter a valid email address.');
        //     return;
        // }
        // if (!password || password.length < 6) {
        //     setError('Password must be at least 6 characters long.');
        //     return;
        // }

        try {
            const response = await axios.post(`${BACKEND_URL}/auth/login`, {
                username: email.trim(),
                password,
            });
            localStorage.setItem("token", response.data.token)
            localStorage.setItem("username", response.data.username)
            alert("Login successful!")
            window.location.href = "/"
        } catch (err: unknown) {
            const axiosError = err as AxiosError<{ message: string }>
            const errorMessage =
                axiosError.response?.data?.message || "Login failed"
            setError(errorMessage)

            // Optional: Redirect to login if message says "Please login"
            if (errorMessage.includes("login")) {
                setTimeout(() => {
                    navigate("/login") // ⬅️ redirect to login after short delay
                }, 2500)
            }
        }
    }

    return (
        <>

            <AppTheme {...props}>
                <CssBaseline enableColorScheme />
                <SignInContainer
                    direction="column"
                    justifyContent="space-between"
                >
                    <ColorModeSelect
                        sx={{ position: "fixed", top: "1rem", right: "1rem" }}
                    />
                    <Card variant="outlined">
                        <Typography
                            component="h1"
                            variant="h4"
                            sx={{
                                width: "100%",
                                fontSize: "clamp(2rem, 10vw, 2.15rem)",
                            }}
                        >
                            Sign in
                        </Typography>
                        <Box
                            component="form"
                            onSubmit={handleSubmit}
                            noValidate
                            sx={{
                                display: "flex",
                                flexDirection: "column",
                                width: "100%",
                                gap: 2,
                            }}
                        >
                            <FormControl>
                                <FormLabel htmlFor="email">Email or Username</FormLabel>
                                <TextField
                                    id="email"
                                    type="text"
                                    name="email"
                                    placeholder="Enter your email or your username"
                                    autoComplete="email"
                                    autoFocus
                                    required
                                    fullWidth
                                    variant="outlined"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                />
                            </FormControl>
                            <FormControl>
                                <FormLabel htmlFor="password">
                                    Password
                                </FormLabel>
                                <TextField
                                    name="password"
                                    placeholder="••••••"
                                    type="password"
                                    id="password"
                                    autoComplete="current-password"
                                    required
                                    fullWidth
                                    variant="outlined"
                                    value={password}
                                    onChange={(e) =>
                                        setPassword(e.target.value)
                                    }
                                />
                            </FormControl>
                            {error && (
                                <Typography color="error" textAlign="center">
                                    {error}
                                </Typography>
                            )}
                            <Button type="submit" fullWidth variant="contained">
                                Sign in
                            </Button>
                        </Box>
                        <Divider>or</Divider>
                        <Box
                            sx={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 2,
                            }}
                        >
                            <Button
                                fullWidth
                                variant="outlined"
                                startIcon={<GoogleIcon />}
                                onClick={() => window.location.href = `${BACKEND_URL}/auth/google/login`}
                            >
                                Sign in with Google
                            </Button>

                            <Button
                                fullWidth
                                variant="outlined"
                                startIcon={<FacebookIcon />}
                                onClick={() => alert('Sign in with Facebook')}
                            >
                                Sign in with Facebook
                            </Button>
                            <Typography sx={{ textAlign: "center" }}>
                                Don&apos;t have an account?{" "}
                                <Link
                                    href="/register"
                                    variant="body2"
                                    sx={{ alignSelf: "center" }}
                                >
                                    Sign up
                                </Link>
                            </Typography>
                        </Box>
                    </Card>
                </SignInContainer>
            </AppTheme>

            <Modal open={open} onClose={handleClose}>
                <Box
                    sx={{
                        position: "absolute",
                        top: "50%",
                        left: "50%",
                        transform: "translate(-50%, -50%)",
                        bgcolor: "background.paper",
                        boxShadow: 24,
                        borderRadius: 2,
                        p: 4,
                        width: { xs: "90%", sm: 400 },
                        textAlign: "center",
                    }}
                >
                    <Typography variant="h6" gutterBottom>
                        Notice
                    </Typography>
                    <Typography sx={{ mb: 2 }}>{popupMessage}</Typography>
                    <Button variant="contained" onClick={handleClose}>
                        OK
                    </Button>
                </Box>
            </Modal>
        </>
    )
}
