import { type Env, textOf, wholeOf } from "./config-env"

const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"])
export const MIN_TOKEN_CHARS = 32
export const DEFAULT_ISSUER = "https://platform.trajectonomics.com"
export const DEFAULT_AUDIENCE = "https://sync.trajectonomics.com"
const MAX_SAFE = Number.MAX_SAFE_INTEGER

export type Numbers = {
	readonly port: number
	readonly historyDays: number
	readonly rateLimitPerHour: number
	readonly maxSpaceBytes: number | null
}

/** The numeric settings, each with its default, and an error for each that is set and not a whole number in range. */
export function numbersOf(env: Env, errors: string[]): Numbers {
	const port = wholeOf(env, "RELAY_PORT", 0, 65535, errors) ?? 8787
	const historyDays = wholeOf(env, "RELAY_HISTORY_DAYS", 1, MAX_SAFE, errors) ?? 30
	const rateLimitPerHour = wholeOf(env, "RELAY_RATE_LIMIT", 1, MAX_SAFE, errors) ?? 10000
	const maxSpaceBytes = wholeOf(env, "RELAY_MAX_SPACE_BYTES", 1, MAX_SAFE, errors) ?? null
	return { port, historyDays, rateLimitPerHour, maxSpaceBytes }
}

/** The token rules: none mode needs one off loopback, a long one without spaces when set, and platform mode takes none. */
export function tokenErrors(auth: string, host: string, token: string | null): string[] {
	if (auth === "platform") {
		return token === null ? [] : ["RELAY_TOKEN is for none mode only: platform mode checks JWTs"]
	}
	if (token !== null && /\s/.test(token)) return ["RELAY_TOKEN must not contain whitespace"]
	if (token !== null && token.length < MIN_TOKEN_CHARS) {
		return [`RELAY_TOKEN must be at least ${MIN_TOKEN_CHARS} characters`]
	}
	if (token === null && !LOOPBACK.has(host)) {
		return [`RELAY_TOKEN is required when RELAY_HOST is ${host}, not a loopback address`]
	}
	return []
}

/** The issuer as the tokens name it: the setting, or the default, without one trailing `/`. */
export function issuerOf(env: Env): string {
	return (textOf(env, "RELAY_ISSUER") ?? DEFAULT_ISSUER).replace(/\/$/, "")
}

/** The issuer must be an https URL (or http on loopback, for a local issuer), and the audience a URL. */
export function urlErrors(env: Env): string[] {
	const issuer = issuerOf(env)
	const audience = textOf(env, "RELAY_AUDIENCE") ?? DEFAULT_AUDIENCE
	const errors: string[] = []
	if (!isUrl(issuer)) {
		errors.push(`RELAY_ISSUER must be a URL, got "${issuer}"`)
	} else if (!isSecure(new URL(issuer))) {
		errors.push(`RELAY_ISSUER must be https, or http on a loopback address, got "${issuer}"`)
	}
	if (!isUrl(audience)) errors.push(`RELAY_AUDIENCE must be a URL, got "${audience}"`)
	return errors
}

function isUrl(value: string): boolean {
	try {
		new URL(value)
		return true
	} catch {
		return false
	}
}

function isSecure(url: URL): boolean {
	if (url.protocol === "https:") return true
	return url.protocol === "http:" && LOOPBACK.has(url.hostname.replace(/^\[(.*)\]$/, "$1"))
}
