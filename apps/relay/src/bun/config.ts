import { type Env, textOf } from "./config-env"
import { DEFAULT_AUDIENCE, DEFAULT_ISSUER, numbersOf, tokenErrors, urlErrors } from "./config-rules"

/** The settings the self-hosted relay reads from its environment (relay ADR 0001, decision 15). */
export type AuthMode = "none" | "platform"

export type ServerConfig = {
	readonly auth: AuthMode
	readonly host: string
	readonly port: number
	/** The one static bearer token of none mode, or `null` when none is set. */
	readonly token: string | null
	/** The one account id of none mode. */
	readonly account: string
	readonly issuer: string
	readonly audience: string
	readonly dataDir: string
	readonly historyDays: number
	readonly rateLimitPerHour: number
	/** The most bytes a space may hold, or `null` for no cap. */
	readonly maxSpaceBytes: number | null
}

export type ConfigResult =
	| { readonly ok: true; readonly config: ServerConfig }
	| { readonly ok: false; readonly errors: readonly string[] }

export type { Env } from "./config-env"

/** Reads and checks every setting, and returns every problem it finds, not only the first. */
export function configFrom(env: Env): ConfigResult {
	const errors: string[] = []
	const auth = textOf(env, "RELAY_AUTH") ?? "none"
	const host = textOf(env, "RELAY_HOST") ?? "127.0.0.1"
	const token = textOf(env, "RELAY_TOKEN") ?? null
	const numbers = numbersOf(env, errors)
	if (auth !== "none" && auth !== "platform") {
		errors.push(`RELAY_AUTH must be "none" or "platform", got "${auth}"`)
	}
	errors.push(...tokenErrors(auth, host, token), ...urlErrors(env))
	if (errors.length > 0) return { ok: false, errors }
	return {
		ok: true,
		config: {
			auth: auth as AuthMode,
			host,
			port: numbers.port,
			token,
			account: textOf(env, "RELAY_ACCOUNT") ?? "local",
			issuer: textOf(env, "RELAY_ISSUER") ?? DEFAULT_ISSUER,
			audience: textOf(env, "RELAY_AUDIENCE") ?? DEFAULT_AUDIENCE,
			dataDir: dataDirOf(env),
			historyDays: numbers.historyDays,
			rateLimitPerHour: numbers.rateLimitPerHour,
			maxSpaceBytes: numbers.maxSpaceBytes,
		},
	}
}

/** The data directory, which the backup and restore commands need without any other setting. */
export function dataDirOf(env: Env): string {
	return textOf(env, "RELAY_DATA") ?? "./data"
}
