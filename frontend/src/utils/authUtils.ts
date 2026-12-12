export const saveToken = (token: string) => {
    localStorage.setItem("token", token)
}

export const getToken = () => {
    return localStorage.getItem("token")
}

export const removeToken = () => {
    localStorage.removeItem("token")
}

interface TokenPayload {
    id?: string
    username?: string
    exp?: number
}

// JWTs use base64url, which plain atob() can't always read.
export const decodeToken = (token: string | null): TokenPayload | null => {
    if (!token) return null
    try {
        const base64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")
        const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=")
        const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
        return JSON.parse(new TextDecoder().decode(bytes))
    } catch {
        return null
    }
}

export const isTokenExpired = (token: string | null): boolean => {
    const payload = decodeToken(token)
    if (!payload) return true
    if (!payload.exp) return false
    return payload.exp * 1000 <= Date.now()
}

// The logged-in user's name, taken from a valid token.
export const getAuthUsername = (): string | null => {
    const token = getToken()
    if (!token || isTokenExpired(token)) return null
    return decodeToken(token)?.username ?? null
}

export const authHeaders = (): Record<string, string> => {
    const token = getToken()
    return token ? { Authorization: `Bearer ${token}` } : {}
}

// Clears the session and sends the user to the login page.
export const logout = () => {
    removeToken()
    localStorage.removeItem("username")
    window.location.href = "/login"
}
