import { asObject, type Credential, parseObject } from "./credentials"
import { jwtExpMs } from "./credentials-extra"

/** The expiry a session states, falling back to the JWT's own exp when it states none we can read. */
function expiryMs(session: Record<string, unknown>, token: string): number | null {
	const stated = session["expires_at"]
	if (typeof stated === "string") {
		const ms = Date.parse(stated)
		if (!Number.isNaN(ms)) return ms
	}
	return jwtExpMs(token)
}

/**
 * Resolves Grok Build's access token from `~/.grok/auth.json`'s `cursor::session` entry without
 * refreshing it. The refresh token is never read.
 */
export function grokCredential(contents: string | null, nowMs: number): Credential {
	if (contents === null) return { ok: false, reason: "missing" }
	const raw = parseObject(contents)?.["cursor::session"]
	if (raw === undefined || raw === null) return { ok: false, reason: "missing" }
	const session = asObject(raw)
	if (session === null) return { ok: false, reason: "malformed" }
	const token = session["key"]
	if (typeof token !== "string" || token.length === 0) return { ok: false, reason: "malformed" }
	const expiresMs = expiryMs(session, token)
	if (expiresMs !== null && expiresMs <= nowMs) return { ok: false, reason: "expired" }
	return { ok: true, token }
}
