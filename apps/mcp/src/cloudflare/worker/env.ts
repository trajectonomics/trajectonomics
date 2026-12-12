import { type ConfigResult, configFrom } from "../../core/config"
import type { McpObject } from "./mcp-object"
import type { TokenIndexObject } from "./token-object"

/** The Worker's bindings and its variables. Only the Worker holds the namespace, so no client can reach an object. */
export type Env = {
	readonly ACCOUNTS: DurableObjectNamespace<McpObject>
	/** The issued-token index (auth ADR 0013): hashes, windows and per-person events. */
	readonly TOKENS: DurableObjectNamespace<TokenIndexObject>
	/** Secrets, set with `wrangler secret put`: the machine-client key, the reader identity, and the client tokens. */
	readonly MCP_CLIENT_KEY_HEX?: string
	readonly MCP_IDENTITY_X25519_HEX?: string
	readonly MCP_IDENTITY_ED25519_SEED_HEX?: string
	readonly MCP_TOKENS?: string
	/** The platform's shared secret for the issued-token admin endpoint. Set in both Workers. */
	readonly MCP_ADMIN_SECRET?: string
	readonly [variable: string]: unknown
}

/** The `MCP_*` variables and secrets, read as text. Anything else in the environment is not a setting. */
export function mcpVarsOf(env: Env): Record<string, string | undefined> {
	const vars: Record<string, string | undefined> = {}
	for (const [name, value] of Object.entries(env)) {
		if (name.startsWith("MCP_") && typeof value === "string") vars[name] = value
	}
	return vars
}

export function configFromEnv(env: Env): ConfigResult {
	return configFrom(mcpVarsOf(env))
}
