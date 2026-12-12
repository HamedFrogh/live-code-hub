import { useFileSystem } from "@/context/FileContext"
import useResponsive from "@/hooks/useResponsive"
import Editor from "./Editor"
import FileTab from "./FileTab"

function EditorComponent() {
    const { openFiles } = useFileSystem()
    const { viewHeight } = useResponsive()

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
            <FileTab />
            <div className="min-h-0 w-full flex-1 overflow-hidden">
                <Editor />
            </div>
        </main>
    )
}

export default EditorComponent
