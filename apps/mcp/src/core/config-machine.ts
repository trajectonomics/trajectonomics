import type { MachineClient, RelayAuth } from "./config"
import { problem } from "./config-lists"
import { keyOf } from "./config-scalars"

type Env = Readonly<Record<string, string | undefined>>

/** The platform token endpoint the hosted reader mints its relay tokens at (auth ADR 0011). */
export const DEFAULT_TOKEN_ENDPOINT = "https://platform.trajectonomics.com/api/auth/oauth2/token"
const KID_SHAPE = /^[A-Za-z0-9._-]{1,64}$/

/**
 * The machine client the server signs in as (auth ADR 0011), when it is configured with a client
 * key instead of a static relay token. Platform mode wants exactly one of the two: a static token
 * dies in fifteen minutes, so a server that runs for longer mints its own. None mode has no token
 * endpoint, so a client key there is a misconfiguration, not a setting.
 */
export function machineClientOf(
	env: Env,
	auth: RelayAuth,
	staticToken: string | undefined,
	errors: string[],
): MachineClient | undefined {
	const keyText = env["MCP_CLIENT_KEY_HEX"]
	const hasKey = keyText !== undefined && keyText !== ""
	if (auth === "none") {
		if (hasKey) problem(errors, KEY_IN_NONE)
		return undefined
	}
	return platformClientOf(env, keyText, hasKey, staticToken, errors)
}

function platformClientOf(
	env: Env,
	keyText: string | undefined,
	hasKey: boolean,
	staticToken: string | undefined,
	errors: string[],
): MachineClient | undefined {
	if (hasKey && staticToken !== undefined) return problem(errors, KEY_AND_TOKEN)
	if (!hasKey) {
		if (staticToken === undefined) problem(errors, KEY_OR_TOKEN)
		return undefined
	}
	const seed = keyOf(keyText, "MCP_CLIENT_KEY_HEX", errors)
	const kid = env["MCP_CLIENT_KID"]
	if (kid === undefined || !KID_SHAPE.test(kid)) return problem(errors, KID_PROBLEM)
	const endpoint = tokenEndpointOf(env, errors)
	if (seed === undefined) return undefined
	return { seed, kid, tokenEndpoint: endpoint as string }
}

const KEY_IN_NONE =
	"MCP_CLIENT_KEY_HEX is for platform mode: a none-mode relay has no token endpoint to mint from"
const KEY_AND_TOKEN =
	"set either MCP_RELAY_TOKEN or MCP_CLIENT_KEY_HEX in platform mode, not both: the client key mints fresh tokens, the static one cannot outlive fifteen minutes"
const KEY_OR_TOKEN =
	"MCP_CLIENT_KEY_HEX is required in platform mode (with MCP_CLIENT_KID): the client key the server signs its token requests with, or a static MCP_RELAY_TOKEN for a short session"
const KID_PROBLEM =
	"MCP_CLIENT_KID is required with MCP_CLIENT_KEY_HEX: the key id the platform holds for this client"

function tokenEndpointOf(env: Env, errors: string[]): string | undefined {
	const value = env["MCP_TOKEN_ENDPOINT"] ?? DEFAULT_TOKEN_ENDPOINT
	let url: URL
	try {
		url = new URL(value)
	} catch {
		return problem(errors, "MCP_TOKEN_ENDPOINT is not a URL: the platform's token endpoint")
	}
	const loopback =
		url.hostname === "127.0.0.1" || url.hostname === "localhost" || url.hostname === "[::1]"
	const allowed =
		url.protocol === "https:" || (url.protocol === "http:" && loopback && url.port !== "")
	if (allowed) return value
	return problem(
		errors,
		"MCP_TOKEN_ENDPOINT must be https, or http on loopback with a port: client assertions travel there",
	)
}
