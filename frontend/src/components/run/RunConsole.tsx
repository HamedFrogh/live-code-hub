import { useRunCode } from "@/context/RunCodeContext"
import { OutputStream } from "@/types/run"
import cn from "classnames"
import { useEffect, useRef } from "react"
import toast from "react-hot-toast"
import { IoClose, IoTrashOutline } from "react-icons/io5"
import { LuCopy } from "react-icons/lu"

const STREAM_CLASSES: Record<OutputStream, string> = {
    stdout: "text-white",
    stderr: "text-red-400",
    stdin: "text-green-400",
    system: "italic text-gray-400",
}

const formatDuration = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`)

function StatusBadge() {
    const { status, exitCode, durationMs } = useRunCode()
    if (status === "idle") return null
    if (status === "running") {
        return (
            <span className="flex items-center gap-1.5 text-xs text-yellow-300">
                <span className="h-2 w-2 animate-pulse rounded-full bg-yellow-300" />
                Running
            </span>
        )
    }
    const time = durationMs !== null ? ` · ${formatDuration(durationMs)}` : ""
    if (status === "stopped") return <span className="text-xs text-gray-400">Stopped{time}</span>
    const ok = status === "success"
    return (
        <span className={cn("text-xs", ok ? "text-primary" : "text-red-400")}>
            {exitCode !== null ? `Exit code ${exitCode}` : "Failed"}
            {time}
        </span>
    )
}

interface RunConsoleProps {
    // "panel": under the editor, output and input side by side.
    // "sidebar": stacked, for the Run view.
    layout?: "panel" | "sidebar"
    onClose?: () => void
}

function RunConsole({ layout = "panel", onClose }: RunConsoleProps) {
    const { output, outputText, input, setInput, clearOutput, isRunning, target } = useRunCode()
    const outputRef = useRef<HTMLDivElement>(null)

    // Keep the newest output in view.
    useEffect(() => {
        const node = outputRef.current
        if (node) node.scrollTop = node.scrollHeight
    }, [output])

    const copyOutput = () => {
        navigator.clipboard.writeText(outputText)
        toast.success("Output copied to clipboard")
    }

    const where =
        target?.where === "browser"
            ? "runs in your browser"
            : target?.where === "server"
              ? "runs on the server"
              : ""

    return (
        <div className="flex h-full min-h-0 w-full flex-col bg-dark text-white">
            <div className="flex h-9 shrink-0 items-center gap-3 border-b border-darkHover px-3">
                <span className="text-sm font-semibold">Console</span>
                {target && (
                    <span className="hidden truncate text-xs text-gray-400 sm:inline" title={target.version}>
                        {target.label}
                        {where && ` · ${where}`}
                    </span>
                )}
                <div className="ml-auto flex items-center gap-3">
                    <StatusBadge />
                    <button onClick={copyOutput} title="Copy output" disabled={!outputText}>
                        <LuCopy size={16} />
                    </button>
                    <button onClick={clearOutput} title="Clear output" disabled={isRunning}>
                        <IoTrashOutline size={16} />
                    </button>
                    {onClose && (
                        <button onClick={onClose} title="Hide console">
                            <IoClose size={18} />
                        </button>
                    )}
                </div>
            </div>
            <div
                className={cn(
                    "flex min-h-0 flex-1",
                    layout === "panel" ? "flex-col md:flex-row" : "flex-col-reverse",
                )}
            >
                <div
                    ref={outputRef}
                    className="min-h-0 flex-1 overflow-auto p-3 font-mono text-sm"
                    aria-live="polite"
                >
                    {output.length === 0 ? (
                        <p className="italic text-gray-500">
                            Press Run to see your program's output here.
                        </p>
                    ) : (
                        <pre className="whitespace-pre-wrap break-words">
                            {output.map((chunk, i) => (
                                <span key={i} className={STREAM_CLASSES[chunk.stream]}>
                                    {chunk.text}
                                </span>
                            ))}
                        </pre>
                    )}
                </div>
                <label
                    className={cn(
                        "flex shrink-0 flex-col gap-1 border-darkHover p-2 text-xs text-gray-400",
                        layout === "panel"
                            ? "h-28 border-t md:h-auto md:w-64 md:border-l md:border-t-0"
                            : "h-36 border-b",
                    )}
                >
                    Input (one answer per line, read by input(), cin, Scanner...)
                    <textarea
                        className="min-h-0 flex-1 resize-none rounded-md border-none bg-darkHover p-2 font-mono text-sm text-white outline-none"
                        placeholder={"Example:\nHamed\n24"}
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        spellCheck={false}
                    />
                </label>
            </div>
        </div>
    )
}

export default RunConsole
