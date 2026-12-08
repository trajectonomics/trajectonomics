import { type Env, textOf, wholeOf } from "../bun/config-env"
import type { RelayConfig } from "../core/index"

/** `allow-list` admits only the accounts in `RELAY_ALLOWED_ACCOUNTS`; `open` admits everyone (relay ADR 0002, decision 4). */
export type Stage = "allow-list" | "open"

/** The hosted relay's settings, read from the Worker's environment. */
export type WorkerConfig = {
	readonly issuer: string
	readonly audience: string
	readonly stage: Stage
	readonly allowedAccounts: ReadonlySet<string>
	readonly historyDays: number
	readonly rateLimitPerHour: number
	readonly maxSpaceBytes: number
	readonly maxSpaces: number
}

export type ConfigResult =
	| { readonly ok: true; readonly config: WorkerConfig }
	| { readonly ok: false; readonly errors: readonly string[] }

const DEFAULT_ISSUER = "https://platform.trajectonomics.com"
const DEFAULT_AUDIENCE = "https://sync.trajectonomics.com"

/** Reads and checks every setting, and returns every problem it finds, not only the first. */
export function configFrom(env: Env): ConfigResult {
	const errors: string[] = []
	const issuer = textOf(env, "RELAY_ISSUER") ?? DEFAULT_ISSUER
	const audience = textOf(env, "RELAY_AUDIENCE") ?? DEFAULT_AUDIENCE
	const stage = textOf(env, "RELAY_STAGE") ?? "allow-list"
	errors.push(...urlErrors(issuer, audience), ...stageErrors(stage))
	const numbers = numbersOf(env, errors)
	if (errors.length > 0) return { ok: false, errors }
	return {
		ok: true,
		config: {
			issuer,
			audience,
			stage: stage as Stage,
			allowedAccounts: accountsOf(textOf(env, "RELAY_ALLOWED_ACCOUNTS")),
			...numbers,
		},
	}
}

function urlErrors(issuer: string, audience: string): string[] {
	return [
		...(isHttps(issuer) ? [] : [`RELAY_ISSUER must be an https URL, got "${issuer}"`]),
		...(isHttps(audience) ? [] : [`RELAY_AUDIENCE must be an https URL, got "${audience}"`]),
	]
}

function stageErrors(stage: string): string[] {
	return stage === "allow-list" || stage === "open"
		? []
		: [`RELAY_STAGE must be "allow-list" or "open", got "${stage}"`]
}

/** The four whole-number settings, each with its default; a bad one is pushed to `errors`. */
function numbersOf(env: Env, errors: string[]) {
	return {
		historyDays: wholeOf(env, "RELAY_HISTORY_DAYS", 1, 3650, errors) ?? 30,
		rateLimitPerHour: wholeOf(env, "RELAY_RATE_LIMIT", 1, 1_000_000, errors) ?? 10_000,
		maxSpaceBytes:
			wholeOf(env, "RELAY_MAX_SPACE_BYTES", 1, 1_099_511_627_776, errors) ?? 268_435_456,
		maxSpaces: wholeOf(env, "RELAY_MAX_SPACES", 1, 10_000, errors) ?? 20,
	}
}

/** The two settings the core reads, from the hosted settings. */
export function relayConfigOf(config: WorkerConfig): RelayConfig {
	return { historyDays: config.historyDays, rateLimitPerHour: config.rateLimitPerHour }
}

/** The comma-separated account ids; an unset or empty list admits nobody. */
export function accountsOf(text: string | undefined): ReadonlySet<string> {
	const ids = (text ?? "")
		.split(",")
		.map((id) => id.trim())
		.filter((id) => id !== "")
	return new Set(ids)
}

/** An https URL, or plain http to this machine only (a local issuer under test). */
export function isHttps(text: string): boolean {
	try {
		const url = new URL(text)
		if (url.protocol === "https:") return true
		return url.protocol === "http:" && LOOPBACK.has(url.hostname)
	} catch {
		return false
	}
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"])
