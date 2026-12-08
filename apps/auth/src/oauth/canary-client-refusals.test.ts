/**
 * What the sync canary is refused (ADR 0010), against the real Better Auth instance: a
 * user-delegated scope, a resource it is not linked to, a public client's grant, any grant but
 * client_credentials, and a resource the token hook refuses (none in the body, only in the query
 * string, or one the platform does not configure). `canary-client.test.ts` covers what
 * the canary is issued.
 */
import { describe, expect, it } from "bun:test"
import { DATA_AUDIENCE, RELAY_AUDIENCE } from "../core/resources"
import {
	assertionFor,
	CANARY,
	CLIENT_ASSERTION_TYPE,
	errorCode,
	freshKey,
	grantFields,
	seedKey,
	tokenRequest,
} from "./canary-client-harness"
import { TEST_BASE_URL, testAuth } from "./test-auth"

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

	it("refuses a resource named only in the query string, which the library ignores", async () => {
		const test = testAuth()
		const key = await freshKey()
		seedKey(test, key.jwk)
		const { resource: _dropped, ...fields } = grantFields(await assertionFor(key.privateKey))

		const response = await tokenRequest(
			test,
			fields,
			`?resource=${encodeURIComponent(RELAY_AUDIENCE)}`,
		)
		// Without the hook's body-only rule this was 200 with an opaque one-hour token (review of #1466).
		expect(response.status).toBe(400)
		expect(await errorCode(response)).toBe("invalid_target")
	})

	it("refuses the platform's userinfo URL as a resource", async () => {
		const test = testAuth()
		const key = await freshKey()
		seedKey(test, key.jwk)

		const response = await tokenRequest(
			test,
			grantFields(await assertionFor(key.privateKey), {
				resource: `${TEST_BASE_URL}/api/auth/oauth2/userinfo`,
			}),
		)
		// Without the hook's rule this was 200 with a one-hour JWT for that audience (review of #1466).
		expect(response.status).toBe(400)
		expect(await errorCode(response)).toBe("invalid_target")
	})

	it("refuses sync:canary to a public client's device flow", async () => {
		const test = testAuth()

		const response = await test.auth.handler(
			new Request(`${TEST_BASE_URL}/api/auth/device/code`, {
				method: "POST",
				headers: {
					"content-type": "application/x-www-form-urlencoded",
					"cf-connecting-ip": "127.0.0.1",
				},
				body: new URLSearchParams({
					client_id: "traj-data-collector",
					scope: "sync:canary",
				}).toString(),
			}),
		)
		expect(response.status).toBe(400)
		expect(await errorCode(response)).toBe("invalid_scope")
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

	it("refuses a request that names no resource, so no token without an audience is issued", async () => {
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
		// Without the token hook's rule Better Auth 1.7.28 answers 200 with an opaque one-hour token
		// that names no audience (ADR 0010, decision 2).
		expect(response.status).toBe(400)
		expect(await errorCode(response)).toBe("invalid_target")
	})
})
