import {
	ed25519PublicKey,
	fromHex,
	isAccountId,
	isRelayOrigin,
	toHex,
	x25519PublicKey,
} from "@trajectonomics/sync-core"
import type { McpIdentity, RelayAuth } from "./config"

const HEX64 = /^[0-9a-f]{64}$/

type Env = Readonly<Record<string, string | undefined>>

import { problem } from "./config-lists"

export function relayUrlOf(env: Env, errors: string[]): string | undefined {
	const value = env["MCP_RELAY_URL"]
	if (value === undefined || value === "")
		return problem(
			errors,
			"MCP_RELAY_URL is required: the relay to read from, such as https://sync.trajectonomics.com",
		)
	if (!isRelayOrigin(value))
		return problem(
			errors,
			"MCP_RELAY_URL is not a relay origin: https anywhere, or http on loopback with a port",
		)
	return value
}

export function relayAuthOf(env: Env, errors: string[]): RelayAuth {
	const value = env["MCP_RELAY_AUTH"] ?? "platform"
	if (value === "none" || value === "platform") return value
	problem(errors, "MCP_RELAY_AUTH is none or platform")
	return "platform"
}

export function relayTokenOf(env: Env, _auth: RelayAuth, _errors: string[]): string | undefined {
	const value = env["MCP_RELAY_TOKEN"]
	if (value !== undefined && value !== "") return value
	return undefined
}

/**
 * The shared secret the platform presents to register issued tokens (auth ADR 0013). Optional:
 * without it the admin endpoint refuses, and operator-provisioned `MCP_TOKENS` still work.
 */
export function adminSecretOf(env: Env, errors: string[]): string | undefined {
	const value = env["MCP_ADMIN_SECRET"]
	if (value === undefined || value === "") return undefined
	if (value.length < 32) return problem(errors, "MCP_ADMIN_SECRET is shorter than 32 characters")
	return value
}

export function accountOf(env: Env, errors: string[]): string | undefined {
	const value = env["MCP_ACCOUNT_ID"]
	if (value === undefined || !isAccountId(value))
		return problem(
			errors,
			"MCP_ACCOUNT_ID is required: the MCP server's own account id, the one people invite as a reader",
		)
	return value
}

export function identityOf(env: Env, errors: string[]): McpIdentity | undefined {
	const x25519 = keyOf(env["MCP_IDENTITY_X25519_HEX"], "MCP_IDENTITY_X25519_HEX", errors)
	const seed = keyOf(env["MCP_IDENTITY_ED25519_SEED_HEX"], "MCP_IDENTITY_ED25519_SEED_HEX", errors)
	if (x25519 === undefined || seed === undefined) return undefined
	return {
		x25519Private: x25519,
		ed25519Seed: seed,
		publicKeys: { x25519: toHex(x25519PublicKey(x25519)), ed25519: toHex(ed25519PublicKey(seed)) },
	}
}

export function keyOf(
	value: string | undefined,
	name: string,
	errors: string[],
): Uint8Array | undefined {
	if (value === undefined || !HEX64.test(value))
		return problem(
			errors,
			`${name} is required: 32 bytes as 64 lowercase hex characters (bun run keygen prints a pair)`,
		)
	return fromHex(value)
}
