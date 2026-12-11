import { describe, expect, it } from "bun:test"
import { clientManifestProblems } from "./client-manifest"
import { DEVICE_CODE_GRANT_TYPE, OAUTH_CLIENTS, type OAuthClientDefinition } from "./clients"
import { DATA_AUDIENCE, OAUTH_RESOURCES, RELAY_AUDIENCE } from "./resources"

/** The manifest entry with this client id; a missing one fails the test rather than passing it. */
function clientNamed(clientId: string): OAuthClientDefinition {
	const client = OAUTH_CLIENTS.find((entry) => entry.clientId === clientId)
	if (client === undefined) throw new Error(`${clientId} is missing from the manifest`)
	return client
}

describe("OAUTH_CLIENTS", () => {
	it("has no manifest problems", () => {
		expect(clientManifestProblems()).toEqual([])
	})

	it("registers the collector as a public device client on the data audience", () => {
		const collector = OAUTH_CLIENTS.find((client) => client.clientId === "traj-data-collector")
		expect(collector).toBeDefined()
		expect(collector?.applicationType).toBe("native")
		expect(collector?.grantTypes).toContain(DEVICE_CODE_GRANT_TYPE)
		expect(collector?.grantTypes).toContain("refresh_token")
		expect(collector?.scopes).toEqual(["openid", "offline_access", "data:ingest"])
		expect(collector?.resource).toBe(DATA_AUDIENCE)
		expect(collector?.redirectUris).toEqual([])
	})

	it("registers the data site as a PKCE web client with the real callback", () => {
		const web = OAUTH_CLIENTS.find((client) => client.clientId === "traj-data-web")
		expect(web).toBeDefined()
		expect(web?.applicationType).toBe("web")
		expect(web?.grantTypes).toContain("authorization_code")
		expect(web?.scopes).toEqual(["openid", "profile", "email"])
		expect(web?.requirePkce).toBe(true)
		expect(web?.redirectUris).toEqual(["https://trajectonomics.com/data/auth/callback"])
		expect(web?.resource).toBe(DATA_AUDIENCE)
	})

	it("registers OpenJot as a PKCE native client on the account audience", () => {
		const openjot = OAUTH_CLIENTS.find((client) => client.clientId === "openjot")
		expect(openjot).toBeDefined()
		expect(openjot?.name).toBe("OpenJot")
		expect(openjot?.applicationType).toBe("native")
		expect(openjot?.grantTypes).toEqual(["authorization_code", "refresh_token"])
		expect(openjot?.responseTypes).toEqual(["code"])
		expect(openjot?.scopes).toEqual(["openid", "profile", "offline_access"])
		expect(openjot?.redirectUris).toEqual(["com.trajectonomics.openjot:/oauth/callback"])
		expect(openjot?.requirePkce).toBe(true)
		expect(openjot?.resource).toBe("https://platform.trajectonomics.com/account")
		expect(openjot?.skipConsent).toBe(false)
	})

	it("keeps every client other than the two machine clients public, with no key set and no machine scope", () => {
		const machine = new Set(["traj-sync-canary", "traj-mcp"])
		for (const client of OAUTH_CLIENTS.filter((entry) => !machine.has(entry.clientId))) {
			expect(client.tokenEndpointAuthMethod).toBe("none")
			expect(client.jwks).toBeUndefined()
			expect(client.clientCredentialsScopes).toBeUndefined()
		}
	})

	it("registers the sync canary as a confidential client-credentials client on the relay", () => {
		const canary = clientNamed("traj-sync-canary")
		expect(canary.name).toBe("Sync canary")
		expect(canary.tokenEndpointAuthMethod).toBe("private_key_jwt")
		expect(canary.grantTypes).toEqual(["client_credentials"])
		expect(canary.responseTypes).toEqual([])
		expect(canary.scopes).toEqual(["sync:canary"])
		expect(canary.clientCredentialsScopes).toEqual(["sync:canary"])
		expect(canary.redirectUris).toEqual([])
		expect(canary.requirePkce).toBe(false)
		expect(canary.resource).toBe(RELAY_AUDIENCE)
		expect(canary.jwks?.keys.map((key) => key.kid)).toEqual(["relay-canary-1"])
	})
})

describe("clientManifestProblems", () => {
	it("rejects two resources on one client by construction of the type", () => {
		const [collector] = OAUTH_CLIENTS
		expect(collector).toBeDefined()
		if (collector === undefined) return
		expect(
			clientManifestProblems([
				{ ...collector, clientId: "duplicate", resource: "https://unregistered.example" },
			]),
		).toContainEqual({
			clientId: "duplicate",
			problem: "resource https://unregistered.example is not registered",
		})
	})

	it("rejects a scope the resource does not allow", () => {
		const [collector] = OAUTH_CLIENTS
		expect(collector).toBeDefined()
		if (collector === undefined) return
		expect(
			clientManifestProblems([
				{ ...collector, clientId: "relay-collector", resource: RELAY_AUDIENCE },
			]),
		).toContainEqual({
			clientId: "relay-collector",
			problem: `scope data:ingest is not allowed for ${RELAY_AUDIENCE}`,
		})
	})

	it("keeps every client on exactly one registered resource", () => {
		const identifiers = new Set(OAUTH_RESOURCES.map((resource) => resource.identifier))
		for (const client of OAUTH_CLIENTS) {
			expect(identifiers.has(client.resource)).toBe(true)
		}
		expect(OAUTH_CLIENTS.every((client) => !client.resource.includes(" "))).toBe(true)
	})

	it("rejects a web client that uses the authorization code without PKCE", () => {
		const openjot = clientNamed("openjot")
		expect(
			clientManifestProblems([
				{ ...openjot, clientId: "lax-web", applicationType: "web", requirePkce: false },
			]),
		).toContainEqual({
			clientId: "lax-web",
			problem: "a web client that uses the authorization code must require PKCE",
		})
	})

	it("rejects a machine-only scope in a client a person can use", () => {
		const collector = clientNamed("traj-data-collector")
		const problem =
			"scope sync:canary is for machines only and needs a client_credentials-only client"
		expect(
			clientManifestProblems([
				{ ...collector, clientId: "public-canary", scopes: [...collector.scopes, "sync:canary"] },
			]),
		).toContainEqual({ clientId: "public-canary", problem })
		const canary = clientNamed("traj-sync-canary")
		expect(
			clientManifestProblems([
				{ ...canary, clientId: "mixed", grantTypes: ["client_credentials", "authorization_code"] },
			]),
		).toContainEqual({ clientId: "mixed", problem })
	})

	it("rejects a client that names no grant, which Better Auth would read as the authorization code", () => {
		const openjot = clientNamed("openjot")
		expect(
			clientManifestProblems([{ ...openjot, clientId: "no-grant", grantTypes: [] }]),
		).toContainEqual({ clientId: "no-grant", problem: "a client names a grant" })
	})

	it("rejects a public client that holds the client_credentials grant or scopes", () => {
		const collector = clientNamed("traj-data-collector")
		const problems = clientManifestProblems([
			{
				...collector,
				clientId: "public-machine",
				grantTypes: ["client_credentials"],
				clientCredentialsScopes: ["data:ingest"],
			},
		]).map((entry) => entry.problem)
		expect(problems).toContain("a public client cannot use the client_credentials grant")
		expect(problems).toContain("a public client cannot hold client_credentials scopes")
	})

	it("rejects a private_key_jwt client without a key set", () => {
		const canary = clientNamed("traj-sync-canary")
		// Leave the key set out entirely: under exactOptionalPropertyTypes an undefined is not a missing key.
		const { jwks: _withKeys, ...withoutKeys } = canary
		expect(clientManifestProblems([{ ...withoutKeys, clientId: "keyless" }])).toContainEqual({
			clientId: "keyless",
			problem: "a private_key_jwt client needs a jwks",
		})
	})

	it("rejects a private key in a client's key set", () => {
		const canary = clientNamed("traj-sync-canary")
		const [key] = canary.jwks?.keys ?? []
		if (key === undefined) throw new Error("the canary has no key to test")
		const leaked = { ...key, d: "c2VjcmV0" }
		expect(
			clientManifestProblems([{ ...canary, clientId: "leaky", jwks: { keys: [leaked] } }]),
		).toContainEqual({ clientId: "leaky", problem: "jwks must hold public keys only" })
	})

	it("rejects a user-delegated scope as a client_credentials scope", () => {
		const canary = clientNamed("traj-sync-canary")
		expect(
			clientManifestProblems([
				{
					...canary,
					clientId: "delegated",
					scopes: ["sync:canary", "openid"],
					clientCredentialsScopes: ["openid"],
				},
			]),
		).toContainEqual({
			clientId: "delegated",
			problem: "scope openid is user-delegated and cannot be a client_credentials scope",
		})
	})

	it("rejects a client_credentials scope the client was never registered for", () => {
		const canary = clientNamed("traj-sync-canary")
		expect(
			clientManifestProblems([{ ...canary, clientId: "unlisted", scopes: [] }]),
		).toContainEqual({
			clientId: "unlisted",
			problem: "client_credentials scope sync:canary is not one of its scopes",
		})
	})
})
