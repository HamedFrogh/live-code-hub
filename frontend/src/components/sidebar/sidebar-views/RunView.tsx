import RunButton from "@/components/run/RunButton"
import RunConsole from "@/components/run/RunConsole"
import { useRunCode } from "@/context/RunCodeContext"
import useResponsive from "@/hooks/useResponsive"

function RunView() {
    const { viewHeight } = useResponsive()
    const { target, serverLanguages } = useRunCode()

    const where =
        target?.where === "browser"
            ? "Runs in your browser, so output appears as it prints."
            : "Runs on the server; output appears when the program ends."

    return (
        <div className="flex flex-col gap-2 p-4" style={{ height: viewHeight }}>
            <h1 className="view-title">Run Code</h1>
            <div className="w-full rounded-md bg-darkHover px-4 py-2 text-sm text-white">
                {target ? (
                    <>
                        <p>
                            Language: <span className="font-semibold">{target.label}</span>
                            {target.version && <span className="text-gray-400"> ({target.version})</span>}
                        </p>
                        <p className="text-xs text-gray-400">{where}</p>
                    </>
                ) : (
                    <p>Open a code file to run it.</p>
                )}
            </div>
            <RunButton className="w-full py-2" />
            <div className="min-h-0 flex-1 overflow-hidden rounded-md border border-darkHover">
                <RunConsole layout="sidebar" />
            </div>
            <p className="text-xs text-gray-500">
                Python and JavaScript run in your browser
                {serverLanguages.length > 0 &&
                    `; ${serverLanguages.length} other languages run on the server`}
                . Press Ctrl+Enter to run.
            </p>
        </div>
    )
}

export default RunView
