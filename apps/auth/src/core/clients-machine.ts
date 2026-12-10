/**
 * The two confidential machine clients (auth ADR 0010 and ADR 0012): the sync canary and the MCP
 * reader. Each signs in as itself with `client_credentials` and a `private_key_jwt` Ed25519
 * assertion, so the platform keeps only the public keys below. The private halves are Worker
 * secrets (`CANARY_CLIENT_KEY`, `MCP_CLIENT_KEY_HEX`) and never live in this repository.
 */
import type { OAuthClientDefinition } from "./clients"
import { RELAY_AUDIENCE } from "./resources"

/** Both machine clients, in the manifest's order: canary first, then the MCP reader. */
export const MACHINE_CLIENTS: readonly OAuthClientDefinition[] = [
	{
		// The sync canary (ADR 0010): the relay's scheduled Worker signs in as itself, with no person.
		// It proves its identity with an Ed25519 client assertion, so the platform keeps only the
		// public key below. The private half is the relay-canary Worker's secret `CANARY_CLIENT_KEY`,
		// which never lives in this repository.
		clientId: "traj-sync-canary",
		name: "Sync canary",
		// `web` is RFC 7591's application type for a server-side client, and the canary is a Worker.
		// Better Auth reads the type only to check redirect URIs, and this client has none.
		applicationType: "web",
		grantTypes: ["client_credentials"],
		responseTypes: [],
		scopes: ["sync:canary"],
		clientCredentialsScopes: ["sync:canary"],
		redirectUris: [],
		requirePkce: false,
		resource: RELAY_AUDIENCE,
		skipConsent: false,
		tokenEndpointAuthMethod: "private_key_jwt",
		jwks: {
			keys: [
				{
					crv: "Ed25519",
					x: "dOfkTsL4fYSlUC_6VwDuMXE9fLpei7KZhgF_FI9Osag",
					kty: "OKP",
					kid: "relay-canary-1",
					alg: "EdDSA",
					use: "sig",
				},
			],
		},
	},
	{
		// The MCP reader (mcp ADR 0001): the OpenJot MCP server signs in as itself, with no person,
		// so it can pull the envelopes of the spaces people invited it into. It proves its identity
		// with an Ed25519 client assertion, so the platform keeps only the public key below. The
		// private half is the MCP server's secret `MCP_CLIENT_KEY_HEX`, which never lives in this
		// repository. Its client id is the account id the MCP server joins spaces as (`traj-mcp` in
		// its hosted `wrangler.jsonc`), because a client-credentials token's `sub` is the client id.
		clientId: "traj-mcp",
		name: "OpenJot MCP reader",
		applicationType: "web",
		grantTypes: ["client_credentials"],
		responseTypes: [],
		scopes: ["sync:mcp"],
		clientCredentialsScopes: ["sync:mcp"],
		redirectUris: [],
		requirePkce: false,
		resource: RELAY_AUDIENCE,
		skipConsent: false,
		tokenEndpointAuthMethod: "private_key_jwt",
		jwks: {
			keys: [
				{
					crv: "Ed25519",
					x: "Prg_0H463y8XitxlVUNLF9CO1Vt3DFs85HQUZItWC8Y",
					kty: "OKP",
					kid: "mcp-reader-1",
					alg: "EdDSA",
					use: "sig",
				},
			],
		},
	},
]
