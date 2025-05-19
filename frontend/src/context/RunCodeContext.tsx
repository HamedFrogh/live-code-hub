import axiosInstance from "@/api/"
import { Language, RunContext as RunContextType } from "@/types/run"
import langMap from "lang-map"
import {
    ReactNode,
    createContext,
    useContext,
    useEffect,
    useState,
} from "react"
import toast from "react-hot-toast"
import { useFileSystem } from "./FileContext"

const RunCodeContext = createContext<RunContextType | null>(null)

export const useRunCode = () => {
    const context = useContext(RunCodeContext)
    if (context === null) {
        throw new Error(
            "useRunCode must be used within a RunCodeContextProvider",
        )
    }
    return context
}

const RunCodeContextProvider = ({ children }: { children: ReactNode }) => {
    const fileSystem = useFileSystem();
    const activeFile = fileSystem.activeFile;
    console.log("💡 RunContext sees:", activeFile?.name);
    const [input, setInput] = useState<string>("")
    const [output, setOutput] = useState<string>("")
    const [isRunning, setIsRunning] = useState<boolean>(false)
    const [supportedLanguages, setSupportedLanguages] = useState<Language[]>([])
    const [selectedLanguage, setSelectedLanguage] = useState<Language>({
        language: "",
        version: "",
        aliases: [],
    })

    useEffect(() => {
        const fetchSupportedLanguages = async () => {
            try {
                const languages = await axiosInstance.get("/runtimes")
                setSupportedLanguages(languages.data)
            } catch (error: any) {
                toast.error("Failed to fetch supported languages")
                if (error?.response?.data) console.error(error?.response?.data)
            }
        }

        fetchSupportedLanguages()
    }, [])

    // Set the selected language based on the file extension
    useEffect(() => {
        if (!activeFile?.name || supportedLanguages.length === 0 ) return

        const extension = activeFile.name.split(".").pop()?.toLowerCase();
        if (!extension) {
            setSelectedLanguage({ language: "", version: "", aliases: [] });
            return;
        }

        const languageNames = langMap.languages(extension)?.map((name: string) =>
            name.toLowerCase()
        ) || [];

        const matchedLanguage = supportedLanguages.find((lang) =>
            lang.aliases.includes(extension) ||
            languageNames.includes(lang.language.toLowerCase())
        );

        if (matchedLanguage) {
            console.log("✅ Detected:", matchedLanguage.language);
            setSelectedLanguage(matchedLanguage);
        } else {
            console.warn("⚠️ No match found for extension:", extension);
            setSelectedLanguage({
                language: extension === "py" ? "python"
                    : extension === "js" ? "javascript"
                        : "",
                version: "",
                aliases: [extension],
            });
        }


        console.log("Active file:", activeFile?.name);
        console.log("Supported languages loaded:", supportedLanguages.length > 0);
        console.log("Detected extension:", extension);
        console.log("Matched language:", matchedLanguage?.language);

    }, [activeFile, supportedLanguages]);


    const runCode = async () => {
        if (!activeFile) {
            return toast.error("No file is open.");
        }

        const extension = activeFile.name.split(".").pop()?.toLowerCase() || "";
        const languageNames = langMap.languages(extension)?.map((name: string) => name.toLowerCase()) || [];

        const matchedLanguage = supportedLanguages.find(
            (lang) => lang.aliases.includes(extension) || languageNames.includes(lang.language.toLowerCase())
        );

        const language = matchedLanguage?.language || extension;
        const version = matchedLanguage?.version || "";

        console.log("▶️ Running", activeFile.name, "as", language);

        try {
            setIsRunning(true);
            toast.loading("Running code...");

            const response = await axiosInstance.post("/execute", {
                language,
                version,
                files: [{ name: activeFile.name, content: activeFile.content }],
                stdin: input,
            });

            setOutput(response.data.run.stderr || response.data.run.stdout || "No output");
        } catch (err: any) {
            console.error(err);
            toast.error("Run failed");
        } finally {
            setIsRunning(false);
            toast.dismiss();
        }
    };


    return (
        <RunCodeContext.Provider
            value={{
                setInput,
                output,
                isRunning,
                supportedLanguages,
                selectedLanguage,
                setSelectedLanguage,
                runCode,
            }}
        >
            {children}
        </RunCodeContext.Provider>
    )
}

export { RunCodeContextProvider }
export default RunCodeContext
