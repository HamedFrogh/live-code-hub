import RunButton from "@/components/run/RunButton"
import RunConsole from "@/components/run/RunConsole"
import { useFileSystem } from "@/context/FileContext"
import { useRunCode } from "@/context/RunCodeContext"
import { useViews } from "@/context/ViewContext"
import useResponsive from "@/hooks/useResponsive"
import { VIEWS } from "@/types/view"
import { useEffect } from "react"
import { IoTerminalOutline } from "react-icons/io5"
import Editor from "./Editor"
import FileTab from "./FileTab"

function EditorComponent() {
    const { openFiles } = useFileSystem()
    const { viewHeight } = useResponsive()
    const { runCode, isConsoleOpen, setIsConsoleOpen } = useRunCode()
    const { activeView, isSidebarOpen } = useViews()
    // When the Run view is open in the sidebar it shows the console, so don't show it twice.
    const consoleInSidebar = isSidebarOpen && activeView === VIEWS.RUN
    const showConsole = isConsoleOpen && !consoleInSidebar

    // Ctrl+Enter (Cmd+Enter on a Mac) runs the open file, like in Replit.
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault()
                e.stopPropagation()
                runCode()
            }
        }
        // Capture, so the editor doesn't also add a new line.
        window.addEventListener("keydown", onKeyDown, true)
        return () => window.removeEventListener("keydown", onKeyDown, true)
    }, [runCode])

    if (openFiles.length <= 0) {
        return (
            <div className="flex h-full w-full items-center justify-center">
                <h1 className="text-xl text-white">
                    No file is currently open.
                </h1>
            </div>
        )
    }

    return (
        // The tabs take a fixed 50px and the editor fills the rest of the visible height,
        // so nothing ends up behind the bottom bar on phones.
        <main
            className="flex w-full flex-col overflow-hidden"
            style={{ height: viewHeight }}
        >
            <div className="flex h-[50px] w-full shrink-0 items-center">
                <div className="min-w-0 flex-1">
                    <FileTab />
                </div>
                <div className="flex shrink-0 items-center gap-2 px-2">
                    {!showConsole && !consoleInSidebar && (
                        <button
                            className="rounded-md p-1.5 text-white hover:bg-darkHover"
                            onClick={() => setIsConsoleOpen(true)}
                            title="Show console"
                        >
                            <IoTerminalOutline size={20} />
                        </button>
                    )}
                    <RunButton />
                </div>
            </div>
            <div className="min-h-0 w-full flex-1 overflow-hidden">
                <Editor />
            </div>
            {showConsole && (
                <div className="h-[40%] min-h-[180px] shrink-0 border-t border-darkHover">
                    <RunConsole onClose={() => setIsConsoleOpen(false)} />
                </div>
            )}
        </main>
    )
}

export default EditorComponent
