import { RunnerError } from "./types"

// fetch with a time limit that also covers reading the answer. Returns the body
// as text, or throws a RunnerError with a message that can be shown to the user.
export const fetchText = async (
    url: string,
    init: { method?: string; headers?: Record<string, string>; body?: string } = {},
    timeoutMs = 30000,
    serviceName = "The code runner",
): Promise<string> => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const timedOut = () =>
        new RunnerError(
            `${serviceName} took longer than ${Math.round(timeoutMs / 1000)} seconds and was stopped.`,
            504,
        )
    try {
        let response: Response
        try {
            response = await fetch(url, { ...init, signal: controller.signal })
        } catch (err) {
            if ((err as Error)?.name === "AbortError") throw timedOut()
            throw new RunnerError(`${serviceName} can't be reached right now. Please try again in a minute.`)
        }
        let text: string
        try {
            text = await response.text()
        } catch (err) {
            if ((err as Error)?.name === "AbortError") throw timedOut()
            throw new RunnerError(`${serviceName} stopped answering. Please try again in a minute.`)
        }
        if (!response.ok) {
            const busy = response.status === 429 || response.status >= 500
            throw new RunnerError(
                busy
                    ? `${serviceName} is busy right now (HTTP ${response.status}). Please try again in a minute.`
                    : `${serviceName} refused the request (HTTP ${response.status}): ${text.slice(0, 300)}`,
            )
        }
        return text
    } finally {
        clearTimeout(timer)
    }
}

// fetch with a time limit. Returns the parsed JSON body, or throws a RunnerError
// with a message that can be shown to the user.
export const fetchJson = async (
    url: string,
    init: { method?: string; headers?: Record<string, string>; body?: string } = {},
    timeoutMs = 30000,
    serviceName = "The code runner",
): Promise<any> => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let response: Response
    try {
        response = await fetch(url, { ...init, signal: controller.signal })
    } catch (err) {
        if ((err as Error)?.name === "AbortError") {
            throw new RunnerError(
                `${serviceName} took longer than ${Math.round(timeoutMs / 1000)} seconds and was stopped.`,
                504,
            )
        }
        throw new RunnerError(`${serviceName} can't be reached right now. Please try again in a minute.`)
    } finally {
        clearTimeout(timer)
    }

    const text = await response.text()
    if (!response.ok) {
        const busy = response.status === 429 || response.status >= 500
        throw new RunnerError(
            busy
                ? `${serviceName} is busy right now (HTTP ${response.status}). Please try again in a minute.`
                : `${serviceName} refused the request (HTTP ${response.status}): ${text.slice(0, 300)}`,
        )
    }
    try {
        return JSON.parse(text)
    } catch {
        throw new RunnerError(`${serviceName} sent an answer that couldn't be read.`)
    }
}
