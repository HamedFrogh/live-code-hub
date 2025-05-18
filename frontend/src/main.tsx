// import React from "react"
import ReactDOM from "react-dom/client"
import App from "./App.tsx"
import AppProvider from "./context/AppProvider.tsx"
import "@/styles/global.css"
import { FileContextProvider } from "@/context/FileContext.tsx"

ReactDOM.createRoot(document.getElementById("root")!).render(
    // <React.StrictMode>
    <AppProvider>
        <FileContextProvider>
        <App />
        </FileContextProvider>
    </AppProvider>,
    // </React.StrictMode>
)
