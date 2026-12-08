/**
 * The sync canary against the real Better Auth instance (ADR 0010): a client-credentials grant
 * authenticated by a private-key JWT, with no person behind it. This file covers what the canary
 * is issued and how it authenticates; `canary-client-refusals.test.ts` covers what it is refused.
 *
 * The committed migration seeds the client with its public key alone, and the private half is the
 * canary Worker's secret, which this repository never holds. So each test swaps the seeded key for
 * a fresh Ed25519 pair it holds, and signs its assertions with that pair. The last test reads the
 * committed row and checks that it holds exactly the committed public key.
 */
import { describe, expect, it } from "bun:test"
import { decodeJwt, decodeProtectedHeader, importJWK, jwtVerify } from "jose"
import { RELAY_AUDIENCE } from "../core/resources"
import {
	assertionFor,
	CANARY,
	COMMITTED_KEY,
	errorCode,
	freshKey,
	grantFields,
	PLATFORM,
	platformKeys,
	seedKey,
	type TokenBody,
	tokenRequest,
} from "./canary-client-harness"
import { testAuth } from "./test-auth"

describe("the sync canary's client-credentials grant", () => {
	it("issues a 15-minute relay token to the canary, with no person and no refresh token", async () => {
		const test = testAuth()
		const key = await freshKey()
		seedKey(test, key.jwk)

		const response = await tokenRequest(test, grantFields(await assertionFor(key.privateKey)))
		expect(response.status).toBe(200)
		const body = (await response.json()) as TokenBody
		expect(body.refresh_token).toBeUndefined()

		expect(decodeProtectedHeader(body.access_token).alg).toBe("EdDSA")
		const claims = decodeJwt(body.access_token)
		expect(claims).toMatchObject({
			sub: CANARY,
			client_id: CANARY,
			aud: RELAY_AUDIENCE,
			scope: "sync:canary",
			iss: PLATFORM,
		})
		expect((claims.exp ?? 0) - (claims.iat ?? 0)).toBe(900)

		const { payload } = await jwtVerify(body.access_token, await platformKeys(test), {
			issuer: PLATFORM,
			audience: RELAY_AUDIENCE,
		})
		expect(payload.sub).toBe(CANARY)
	})

	it("refuses an assertion signed by a key the platform does not hold", async () => {
		const test = testAuth()
		const held = await freshKey()
		seedKey(test, held.jwk)
		const stranger = await freshKey()

		const response = await tokenRequest(test, grantFields(await assertionFor(stranger.privateKey)))
		expect(response.status).toBe(401)
		expect(await errorCode(response)).toBe("invalid_client")
	})

	it("refuses an assertion minted for another audience, even with a key the platform holds", async () => {
		const test = testAuth()
		const key = await freshKey()
		seedKey(test, key.jwk)

		const response = await tokenRequest(
			test,
			grantFields(await assertionFor(key.privateKey, "https://evil.example/token")),
		)
		expect(response.status).toBe(401)
		expect(await errorCode(response)).toBe("invalid_client")
	})

	it("refuses the canary without any assertion, so a client id alone authenticates nothing", async () => {
		const test = testAuth()

		const response = await tokenRequest(test, {
			grant_type: "client_credentials",
			client_id: CANARY,
			resource: RELAY_AUDIENCE,
			scope: "sync:canary",
		})
		expect(response.status).toBe(400)
		expect(await errorCode(response)).toBe("invalid_client")
	})

	it("refuses the same assertion a second time", async () => {
		const test = testAuth()
		const key = await freshKey()
		seedKey(test, key.jwk)
		const assertion = await assertionFor(key.privateKey)

		const first = await tokenRequest(test, grantFields(assertion))
		expect(first.status).toBe(200)
		const second = await tokenRequest(test, grantFields(assertion))
		expect(second.status).toBe(400)
		expect(await errorCode(second)).toBe("invalid_client")
	})

	it("seeds the committed row with the public key alone, no client secret, and the relay only", async () => {
		const test = testAuth()
		const row = test.database
			.query(`select "clientSecret", "grantTypes", "jwks" from "oauthClient" where "clientId" = ?`)
			.get(CANARY) as { clientSecret: string | null; grantTypes: string; jwks: string }
		expect(row.clientSecret).toBeNull()
		expect(JSON.parse(row.grantTypes)).toEqual(["client_credentials"])

		const jwks = JSON.parse(row.jwks) as { keys: Record<string, unknown>[] }
		expect(jwks).toEqual({ keys: [COMMITTED_KEY] })
		expect(row.jwks).not.toContain('"d"')
		await expect(importJWK(COMMITTED_KEY, "EdDSA")).resolves.toBeDefined()

		const links = test.database
			.query(`select "resourceId" from "oauthClientResource" where "clientId" = ?`)
			.all(CANARY) as { resourceId: string }[]
		expect(links.map((link) => link.resourceId)).toEqual([RELAY_AUDIENCE])
	})
})
