/**
 * The first-party OAuth clients, registered server-side. Production keeps `clientPrivileges`
 * closed, so no signed-in user can create a client over HTTP; this manifest is the only source.
 * `scripts/generate-clients.ts` turns it into a numbered migration, and the deploy workflow
 * applies migrations before the Worker starts (ADR 0002).
 *
 * Every client is linked to exactly one resource (gate 1 and gate 5). Client ids are public and
 * stable. Every client is public (`tokenEndpointAuthMethod: "none"`, so it holds no secret) except
 * the sync canary, which is confidential (ADR 0010): it proves itself with a private-key JWT, so
 * this manifest holds its public key and never a secret or a private key.
 */
import { ACCOUNT_AUDIENCE, DATA_AUDIENCE, type OAuthScope, RELAY_AUDIENCE } from "./resources"

export const DEVICE_CODE_GRANT_TYPE = "urn:ietf:params:oauth:grant-type:device_code"
export const CLIENT_CREDENTIALS_GRANT = "client_credentials"

/** An Ed25519 public key as RFC 8037 writes one. It carries the public `x` only, never a private member. */
export type PublicJwk = {
	readonly kty: "OKP"
	readonly crv: "Ed25519"
	readonly x: string
	readonly kid: string
	readonly alg: "EdDSA"
	readonly use: "sig"
}

/** The RFC 7517 JWK Set that Better Auth reads from `oauthClient.jwks`: `{ keys: [...] }`. */
export type PublicJwkSet = { readonly keys: readonly PublicJwk[] }

export type OAuthClientDefinition = {
	/** Public, stable client id. */
	clientId: string
	name: string
	applicationType: "native" | "web"
	grantTypes: readonly string[]
	responseTypes: readonly string[]
	scopes: readonly OAuthScope[]
	redirectUris: readonly string[]
	requirePkce: boolean
	/** The one RFC 8707 resource this client may request. */
	resource: string
	skipConsent: boolean
	/** How the client authenticates at the token endpoint. `none` is every public client. */
	tokenEndpointAuthMethod: "none" | "private_key_jwt"
	/** The public keys a `private_key_jwt` client's assertions are verified against. */
	jwks?: PublicJwkSet
	/** The scopes its `client_credentials` grant may request. Absent means none. */
	clientCredentialsScopes?: readonly OAuthScope[]
}

/** The scopes a client's `client_credentials` grant may request: the manifest's list, or none. */
export function clientCredentialsScopesOf(client: OAuthClientDefinition): readonly OAuthScope[] {
	return client.clientCredentialsScopes ?? []
}

export const OAUTH_CLIENTS: readonly OAuthClientDefinition[] = [
	{
		// The data collector CLI: RFC 8628 device authorization, then refresh.
		clientId: "traj-data-collector",
		name: "traj data collector",
		applicationType: "native",
		grantTypes: [DEVICE_CODE_GRANT_TYPE, "refresh_token"],
		responseTypes: [],
		scopes: ["openid", "offline_access", "data:ingest"],
		redirectUris: [],
		requirePkce: false,
		resource: DATA_AUDIENCE,
		skipConsent: false,
		tokenEndpointAuthMethod: "none",
	},
	{
		// The data site's web sign-in: authorization code with PKCE.
		clientId: "traj-data-web",
		name: "Trajectonomics data site",
		applicationType: "web",
		grantTypes: ["authorization_code"],
		responseTypes: ["code"],
		scopes: ["openid", "profile", "email"],
		redirectUris: ["https://trajectonomics.com/data/auth/callback"],
		requirePkce: true,
		resource: DATA_AUDIENCE,
		skipConsent: false,
		tokenEndpointAuthMethod: "none",
	},
	{
		// The Android app: RFC 8252 private-use URI scheme on our own reverse domain. It reads a
		// name and a picture, never an email.
		clientId: "openjot",
		name: "OpenJot",
		applicationType: "native",
		grantTypes: ["authorization_code", "refresh_token"],
		responseTypes: ["code"],
		scopes: ["openid", "profile", "offline_access"],
		redirectUris: ["com.trajectonomics.openjot:/oauth/callback"],
		requirePkce: true,
		resource: ACCOUNT_AUDIENCE,
		skipConsent: false,
		tokenEndpointAuthMethod: "none",
	},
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
		grantTypes: [CLIENT_CREDENTIALS_GRANT],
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
]
