import { grantsOf, tokensOf } from "./config-lists"
import { machineClientOf } from "./config-machine"
import {
	accountOf,
	adminSecretOf,
	identityOf,
	relayAuthOf,
	relayTokenOf,
	relayUrlOf,
} from "./config-scalars"

export { MIN_TOKEN_CHARS } from "./config-lists"

/** How the MCP server proves itself to the relay: the platform's tokens, or one shared token (auth ADR 0001). */
export type RelayAuth = "none" | "platform"

/** The MCP reader identity: the private halves stay in env secrets, the public halves go in its join request. */
export type McpIdentity = {
	readonly x25519Private: Uint8Array
	readonly ed25519Seed: Uint8Array
	readonly publicKeys: { readonly x25519: string; readonly ed25519: string }
}

/**
 * The machine client this server signs in as (auth ADR 0012): it mints its own relay tokens with a
 * private-key JWT assertion, so no fifteen-minute token is ever configured by hand. The seed is a
 * secret; the kid names the public key the platform holds for this client.
 */
export type MachineClient = {
	readonly seed: Uint8Array
	readonly kid: string
	readonly tokenEndpoint: string
}

/** The server's whole setting, parsed once from the environment by either adapter. */
export type McpConfig = {
	readonly relayUrl: string
	readonly relayAuth: RelayAuth
	readonly relayToken?: string
	readonly machineClient?: MachineClient
	readonly accountId: string
	readonly identity: McpIdentity
	/** One bearer token per person, keyed by the account it acts for. */
	readonly tokens: ReadonlyMap<string, string>
	/** The spaces each person granted at provisioning, keyed by their account. Setup grants join these in the store. */
	readonly grants: ReadonlyMap<string, readonly string[]>
	/** The platform's shared secret for the issued-token admin endpoint, when this server accepts one. */
	readonly adminSecret?: string
}

export type ConfigResult =
	| { readonly ok: true; readonly config: McpConfig }
	| { readonly ok: false; readonly errors: readonly string[] }

type Env = Readonly<Record<string, string | undefined>>

/** Every setting, with every problem reported at once (the relay's config rule). Secrets never appear in a problem. */
export function configFrom(env: Env): ConfigResult {
	const errors: string[] = []
	const relayUrl = relayUrlOf(env, errors)
	const relayAuth = relayAuthOf(env, errors)
	const relayToken = relayTokenOf(env, relayAuth, errors)
	const machineClient = machineClientOf(env, relayAuth, relayToken, errors)
	const accountId = accountOf(env, errors)
	const identity = identityOf(env, errors)
	const tokens = tokensOf(env, errors)
	const grants = grantsOf(env, tokens, errors)
	const adminSecret = adminSecretOf(env, errors)
	if (errors.length > 0) return { ok: false, errors }
	return {
		ok: true,
		config: {
			relayUrl: relayUrl as string,
			relayAuth,
			...(relayToken === undefined ? {} : { relayToken }),
			...(machineClient === undefined ? {} : { machineClient }),
			accountId: accountId as string,
			identity: identity as McpIdentity,
			tokens,
			grants,
			...(adminSecret === undefined ? {} : { adminSecret }),
		},
	}
}
