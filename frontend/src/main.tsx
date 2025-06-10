import ReactDOM from "react-dom/client"
import App from "./App.tsx"
import "@/styles/global.css"
import {
    AppContextProvider,
    ChatContextProvider,
    FileContextProvider,
    RunCodeContextProvider,
    SettingContextProvider,
    SocketProvider,
    ViewContextProvider,
} from "@/context"
import AppTheme from "@/theme/AppTheme.tsx" // or separate imports if needed

ReactDOM.createRoot(document.getElementById("root")!).render(
    <AppContextProvider>
        <SocketProvider>
            <SettingContextProvider>
                <ViewContextProvider>
                    <FileContextProvider>
                        <RunCodeContextProvider>
                            <ChatContextProvider>
                                <AppTheme>
                                    <App />
                                </AppTheme>
                            </ChatContextProvider>
                        </RunCodeContextProvider>
                    </FileContextProvider>
                </ViewContextProvider>
            </SettingContextProvider>
        </SocketProvider>
    </AppContextProvider>
)


