import AIAssistant from "@/components/AIAssistant";
import useResponsive from "@/hooks/useResponsive"

const AssistantView = () => {
    const { viewHeight } = useResponsive()

    return (
        <div
            className="flex max-h-full min-h-[400px] w-full flex-col gap-2 p-4"
            style={{ height: viewHeight }}
        >
            <h1 className="view-title">AI Assistant</h1>
            <AIAssistant />
        </div>
    );
}

export default AssistantView
