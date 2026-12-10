/**
 * The MCP reader against the real Better Auth instance (mcp ADR 0001, auth ADR 0012): a
 * client-credentials grant authenticated by a private-key JWT, with no person behind it. Its token
 * is what lets the hosted MCP server pull a space's envelopes from the relay as `traj-mcp`.
 *
 * The committed migration seeds the client with its public key alone, and the private half is the
 * MCP server's secret, which this repository never holds. So each test swaps the seeded key for a
 * fresh Ed25519 pair it holds, and signs its assertions with that pair. The last test reads the
 * committed row and checks that it holds exactly the manifest's public key.
 */
import { describe, expect, it } from "bun:test"
import { decodeJwt, decodeProtectedHeader, importJWK, type JWK, jwtVerify, SignJWT } from "jose"
import { OAUTH_CLIENTS } from "../core/clients"
import { RELAY_AUDIENCE } from "../core/resources"
import {
	freshKey,
	grantFields,
	PLATFORM,
	type PrivateKey,
	platformKeys,
	TOKEN_ENDPOINT,
	type TokenBody,
	tokenRequest,
} from "./canary-client-harness"
import { type TestAuth, testAuth } from "./test-auth"

const MCP = "traj-mcp"
const MCP_KID = "mcp-reader-1"

/** A client assertion for traj-mcp: one use, valid for a minute, for the token endpoint. */
async function assertionForMcp(privateKey: PrivateKey): Promise<string> {
	const now = Math.floor(Date.now() / 1000)
	return new SignJWT({})
		.setProtectedHeader({ alg: "EdDSA", kid: MCP_KID })
		.setIssuer(MCP)
		.setSubject(MCP)
		.setAudience(TOKEN_ENDPOINT)
		.setIssuedAt(now)
		.setExpirationTime(now + 60)
		.setJti(crypto.randomUUID())
		.sign(privateKey)
}

/** Replaces the seeded traj-mcp key with one the test holds, so the test can sign for it. */
function seedMcpKey(test: TestAuth, jwk: JWK): void {
	test.database
		.query(`update "oauthClient" set "jwks" = ? where "clientId" = ?`)
		.run(JSON.stringify({ keys: [jwk] }), MCP)
}

describe("the MCP reader's client-credentials grant", () => {
	it("registers traj-mcp in the manifest as a confidential relay client with the sync:mcp scope only", () => {
		const mcp = OAUTH_CLIENTS.find((client) => client.clientId === MCP)
		expect(mcp).toBeDefined()
		expect(mcp?.name).toBe("OpenJot MCP reader")
		expect(mcp?.tokenEndpointAuthMethod).toBe("private_key_jwt")
		expect(mcp?.grantTypes).toEqual(["client_credentials"])
		expect(mcp?.responseTypes).toEqual([])
		expect(mcp?.scopes).toEqual(["sync:mcp"])
		expect(mcp?.clientCredentialsScopes).toEqual(["sync:mcp"])
		expect(mcp?.redirectUris).toEqual([])
		expect(mcp?.requirePkce).toBe(false)
		expect(mcp?.resource).toBe(RELAY_AUDIENCE)
		expect(mcp?.jwks?.keys.map((key) => key.kid)).toEqual([MCP_KID])
	})

	it("issues a 15-minute relay token to traj-mcp, with no person and no refresh token", async () => {
		const test = testAuth()
		const key = await freshKey(MCP_KID)
		seedMcpKey(test, key.jwk)

		const response = await tokenRequest(
			test,
			grantFields(await assertionForMcp(key.privateKey), {
				client_id: MCP,
				scope: "sync:mcp",
			}),
		)
		expect(response.status).toBe(200)
		const body = (await response.json()) as TokenBody
		expect(body.refresh_token).toBeUndefined()

		expect(decodeProtectedHeader(body.access_token).alg).toBe("EdDSA")
		const claims = decodeJwt(body.access_token)
		expect(claims).toMatchObject({
			sub: MCP,
			client_id: MCP,
			aud: RELAY_AUDIENCE,
			scope: "sync:mcp",
			iss: PLATFORM,
		})
		expect((claims.exp ?? 0) - (claims.iat ?? 0)).toBe(900)

		const { payload } = await jwtVerify(body.access_token, await platformKeys(test), {
			issuer: PLATFORM,
			audience: RELAY_AUDIENCE,
		})
		expect(payload.sub).toBe(MCP)
	})

	it("seeds the committed row with the public key alone, no client secret, and the relay only", async () => {
		const test = testAuth()
		const row = test.database
			.query(`select "clientSecret", "grantTypes", "jwks" from "oauthClient" where "clientId" = ?`)
			.get(MCP) as { clientSecret: string | null; grantTypes: string; jwks: string }
		expect(row.clientSecret).toBeNull()
		expect(JSON.parse(row.grantTypes)).toEqual(["client_credentials"])

		const manifest = OAUTH_CLIENTS.find((client) => client.clientId === MCP)
		const jwks = JSON.parse(row.jwks) as { keys: Record<string, unknown>[] }
		expect(jwks.keys).toEqual([...(manifest?.jwks?.keys ?? [])])
		expect(row.jwks).not.toContain('"d"')
		for (const key of manifest?.jwks?.keys ?? [])
			await expect(importJWK(key, "EdDSA")).resolves.toBeDefined()

		const links = test.database
			.query(`select "resourceId" from "oauthClientResource" where "clientId" = ?`)
			.all(MCP) as { resourceId: string }[]
		expect(links.map((link) => link.resourceId)).toEqual([RELAY_AUDIENCE])
	})
})
