/**
 * What the sync canary is refused (ADR 0010), against the real Better Auth instance: a
 * user-delegated scope, a resource it is not linked to, a public client's grant, any grant but
 * client_credentials, and a request that names no resource. `canary-client.test.ts` covers what
 * the canary is issued.
 */
import { describe, expect, it } from "bun:test"
import { DATA_AUDIENCE } from "../core/resources"
import {
	assertionFor,
	CANARY,
	CLIENT_ASSERTION_TYPE,
	errorCode,
	freshKey,
	grantFields,
	seedKey,
	type TokenBody,
	tokenRequest,
} from "./canary-client-harness"
import { testAuth } from "./test-auth"

const DEVICE_CODE_GRANT = "urn:ietf:params:oauth:grant-type:device_code"

describe("the sync canary's refusals", () => {
	it("refuses a user-delegated scope", async () => {
		const test = testAuth()
		const key = await freshKey()
		seedKey(test, key.jwk)

		const response = await tokenRequest(
			test,
			grantFields(await assertionFor(key.privateKey), { scope: "openid" }),
		)
		expect(response.status).toBe(400)
		expect(await errorCode(response)).toBe("invalid_scope")
	})

	it("refuses a resource the canary is not linked to", async () => {
		const test = testAuth()
		const key = await freshKey()
		seedKey(test, key.jwk)

		const response = await tokenRequest(
			test,
			grantFields(await assertionFor(key.privateKey), { resource: DATA_AUDIENCE }),
		)
		expect(response.status).toBe(400)
		expect(await errorCode(response)).toBe("invalid_target")
	})

	it("refuses the client_credentials grant to a public client", async () => {
		const test = testAuth()

		const response = await tokenRequest(test, {
			grant_type: "client_credentials",
			client_id: "traj-data-collector",
			resource: DATA_AUDIENCE,
			scope: "data:ingest",
		})
		expect(response.status).toBe(400)
		expect(await errorCode(response)).toBe("unauthorized_client")
	})

	it("refuses the canary any grant but client_credentials", async () => {
		const test = testAuth()
		const key = await freshKey()
		seedKey(test, key.jwk)

		const refresh = await tokenRequest(
			test,
			grantFields(await assertionFor(key.privateKey), {
				grant_type: "refresh_token",
				refresh_token: "not-a-real-token",
			}),
		)
		expect(refresh.status).toBe(400)
		expect(await errorCode(refresh)).toBe("unauthorized_client")

		const device = await tokenRequest(
			test,
			grantFields(await assertionFor(key.privateKey), {
				grant_type: DEVICE_CODE_GRANT,
				device_code: "not-a-real-code",
			}),
		)
		expect(device.status).toBe(400)
		expect(await errorCode(device)).toBe("unauthorized_client")
	})

	it("issues an opaque one-hour token with no audience when the request names no resource", async () => {
		const test = testAuth()
		const key = await freshKey()
		seedKey(test, key.jwk)

		const response = await tokenRequest(test, {
			grant_type: "client_credentials",
			client_id: CANARY,
			client_assertion_type: CLIENT_ASSERTION_TYPE,
			client_assertion: await assertionFor(key.privateKey),
			scope: "sync:canary",
		})
		// The canary always names its resource (ADR 0010). Without one the library has no audience to
		// put in a JWT, so the token is opaque: the relay cannot verify it and it names no audience,
		// so it can never be taken for a relay token.
		expect(response.status).toBe(200)
		const body = (await response.json()) as TokenBody
		expect(body.access_token.split(".")).not.toHaveLength(3)
		// Not the canary's fifteen minutes: with no resource the library falls back to its one-hour default.
		expect(body.expires_in).toBe(3600)
	})
})
