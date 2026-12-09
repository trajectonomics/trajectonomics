import { type ConfigResult, configFrom, type McpConfig } from "../core/config"

/** The environment this adapter reads. */
export type Env = Readonly<Record<string, string | undefined>>

/** The Bun server's settings: the shared config plus where to listen and keep the cached states. */
export type BunConfig = {
	readonly config: McpConfig
	readonly dataDir: string
	readonly host: string
	readonly port: number
}

export type BunConfigResult =
	| { readonly ok: true; readonly settings: BunConfig }
	| { readonly ok: false; readonly errors: readonly string[] }

/** Every setting, with every problem reported at once. */
export function settingsFrom(env: Env): BunConfigResult {
	const errors: string[] = []
	const parsed = configFrom(env)
	if (!parsed.ok) errors.push(...parsed.errors)
	const port = portOf(env, errors)
	if (errors.length > 0) return { ok: false, errors }
	return {
		ok: true,
		settings: {
			config: (parsed as Extract<ConfigResult, { ok: true }>).config,
			dataDir: env["MCP_DATA"] ?? "./data",
			host: env["MCP_HOST"] ?? "127.0.0.1",
			port: port as number,
		},
	}
}

function portOf(env: Env, errors: string[]): number | undefined {
	const text = env["MCP_PORT"] ?? "8788"
	const port = Number(text)
	if (!Number.isInteger(port) || port < 0 || port > 65535) {
		errors.push("MCP_PORT is a port number from 0 to 65535 (0 picks a free one)")
		return undefined
	}
	return port
}
