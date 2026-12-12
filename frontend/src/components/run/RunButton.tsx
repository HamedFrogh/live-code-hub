import { useRunCode } from "@/context/RunCodeContext"
import cn from "classnames"
import { IoPlay, IoStop } from "react-icons/io5"

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)

// The green Run button; it turns into Stop while a program runs.
function RunButton({ className }: { className?: string }) {
    const { isRunning, runCode, stopRun, target } = useRunCode()
    const shortcut = isMac ? "Cmd+Enter" : "Ctrl+Enter"

    if (isRunning) {
        return (
            <button
                className={cn(
                    "flex items-center justify-center gap-1.5 rounded-md bg-red-500 px-3 py-1.5 text-sm font-bold text-white hover:bg-red-600",
                    className,
                )}
                onClick={stopRun}
                title="Stop the program"
            >
                <IoStop size={16} />
                Stop
            </button>
        )
    }

    return (
        <button
            className={cn(
                "flex items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-bold text-black hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50",
                className,
            )}
            onClick={runCode}
            disabled={!target}
            title={target ? `Run ${target.label} (${shortcut})` : "This file can't be run"}
        >
            <IoPlay size={16} />
            Run
        </button>
    )
}

export default RunButton
