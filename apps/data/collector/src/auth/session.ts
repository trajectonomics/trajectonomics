import { requireSecureIssuer } from "./config"
import type { Credentials } from "./credentials"
import type { AuthFetch } from "./http"
import { type RefreshOutcome, refreshOnce } from "./refresh"
import type { TokenSet } from "./tokens"

/** The grant can no longer be refreshed; only a new sign-in helps. */
export class SignInExpiredError extends Error {
	constructor() {
		super("sign-in expired or was revoked; run the collector's login command again")
		this.name = "SignInExpiredError"
	}
}

/** Network, clock, file and wait hooks; every read sees a logout or another run's rotation. */
export type SessionDeps = {
	fetch: AuthFetch
	nowIso: () => string
	/** Re-reads the credentials file: null after a logout, another token after a rotation. */
	read: () => Credentials | null
	save: (credentials: Credentials) => void | Promise<void>
	sleep: (milliseconds: number) => Promise<void>
}

/** Refresh attempts in total; auth keeps a rotated refresh token usable for 60 seconds. */
export const REFRESH_ATTEMPTS = 3

/** Wait between attempts, so all three stay inside auth's 60-second reuse window. */
export const REFRESH_RETRY_MS = 2_000

/** Saves the rotation only while the file still holds the token this run refreshed. */
async function saveRotation(
	credentials: Credentials,
	tokens: TokenSet,
	deps: SessionDeps,
): Promise<string> {
	const rotated: Credentials = {
		...credentials,
		refreshToken: tokens.refreshToken,
		refreshedAt: deps.nowIso(),
	}
	// A logout (no file) or a newer login or rotation (another token) wins. This run may still send
	// with the access token it just received, but it must never recreate or overwrite the file. A
	// file that cannot be read now is left alone too, so the run keeps the token auth already rotated.
	let onDisk: Credentials | null = null
	try {
		onDisk = deps.read()
	} catch {
		return tokens.accessToken
	}
	if (onDisk !== null && onDisk.refreshToken === credentials.refreshToken) {
		await deps.save(rotated)
	}
	return tokens.accessToken
}

/** Retries once with the token another run saved, or reports the grant as gone. */
async function refreshAfterRotation(startedWith: string, deps: SessionDeps): Promise<string> {
	const latest = deps.read()
	if (latest === null || latest.refreshToken === startedWith) throw new SignInExpiredError()
	requireSecureIssuer(latest.issuer)
	const outcome = await refreshOnce(latest, deps.fetch)
	if (outcome.kind === "expired") throw new SignInExpiredError()
	if (outcome.kind === "retry") throw new Error(outcome.message)
	return await saveRotation(latest, outcome.tokens, deps)
}

/**
 * Refreshes once and returns a 15-minute access token. The file is rewritten first, so a read-only
 * disk fails before auth rotates the grant. A rotation is saved only while the file still holds the
 * token this run started from. When auth answers `invalid_grant`, another run may have rotated the
 * token first: re-read the file and retry once with its token. The file stores no access token, so
 * that retry always refreshes.
 */
export async function accessToken(credentials: Credentials, deps: SessionDeps): Promise<string> {
	requireSecureIssuer(credentials.issuer)
	// A missing file is a logout since this run read it: never refresh a grant the person signed out of.
	const start = deps.read()
	if (start === null) throw new SignInExpiredError()
	requireSecureIssuer(start.issuer)
	await deps.save(start)
	for (let attempt = 1; attempt <= REFRESH_ATTEMPTS; attempt += 1) {
		const outcome: RefreshOutcome = await refreshOnce(start, deps.fetch)
		if (outcome.kind === "expired") return await refreshAfterRotation(start.refreshToken, deps)
		if (outcome.kind === "tokens") return await saveRotation(start, outcome.tokens, deps)
		if (attempt === REFRESH_ATTEMPTS) throw new Error(outcome.message)
		await deps.sleep(REFRESH_RETRY_MS)
	}
	throw new Error("token refresh failed: no attempts made")
}
