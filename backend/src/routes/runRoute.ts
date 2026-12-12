import express from "express"
import { authenticateToken, getAuthUsername } from "../middleware/authMiddleware"
import { RunnerError, createRateLimiter, listRuntimes, parseRunBody, runCode } from "../runner"

const router = express.Router()

// 20 runs a minute per user is plenty for normal use and protects the free runner.
const allowRun = createRateLimiter(20, 60 * 1000)

const sendError = (res: express.Response, err: unknown, fallback: string) => {
    if (err instanceof RunnerError) {
        res.status(err.status).json({ message: err.message })
        return
    }
    console.error(fallback, err)
    res.status(500).json({ message: fallback })
}

// The languages that run on the server, with the compiler version used for each.
router.get("/languages", async (_req, res) => {
    try {
        res.json(await listRuntimes())
    } catch (err) {
        sendError(res, err, "Couldn't load the list of languages.")
    }
})

// Runs one file. Body: { main: {name, content}, files?: [{name, content}], stdin?: string, language?: string }
router.post("/", authenticateToken, async (req, res) => {
    const username = getAuthUsername(req)
    if (!allowRun(username)) {
        res.status(429).json({ message: "You're running code very fast. Please wait a few seconds and try again." })
        return
    }
    try {
        const { languageHint, request } = parseRunBody(req.body)
        const started = Date.now()
        const result = await runCode(languageHint, request)
        console.log(
            `Run: ${result.language} via ${result.provider} for ${username} in ${Date.now() - started} ms, exit ${result.run?.exitCode ?? "compile error"}`,
        )
        res.json(result)
    } catch (err) {
        if (err instanceof RunnerError) console.warn(`Run failed for ${username}: ${err.message}`)
        sendError(res, err, "Running the code failed.")
    }
})

export default router
