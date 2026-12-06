/**
 * The Thai LINE channel against the real Better Auth instance: the provider the plugin registers,
 * the authorization URL the person is sent to, and the callback Better Auth answers. The endpoint
 * names are 1.7.28's (`/sign-in/social`, `/callback/:providerId`); the generic-OAuth plugin registers
 * LINE as a social provider and needs no separate sign-in endpoint.
 */
import { describe, expect, it } from "bun:test"
import { postJson, TEST_BASE_URL, testAuth } from "./test-auth"

const CHANNEL = {
	LINE_TH_CLIENT_ID: "synthetic-line-id",
	LINE_TH_CLIENT_SECRET: "synthetic-secret",
}

describe("the Thai LINE channel", () => {
	it("offers LINE with the platform callback when both secrets exist", async () => {
		const { auth } = testAuth(CHANNEL)
		const response = await auth.handler(
			postJson("/sign-in/social", {
				provider: "line-th",
				callbackURL: `${TEST_BASE_URL}/account/`,
			}),
		)
		const text = await response.text()
		expect(response.status, text).toBe(200)

		const { url } = JSON.parse(text) as { url: string }
		const authorization = new URL(url)
		expect(authorization.origin).toBe("https://access.line.me")
		expect(authorization.pathname).toBe("/oauth2/v2.1/authorize")
		expect(authorization.searchParams.get("client_id")).toBe("synthetic-line-id")
		expect(authorization.searchParams.get("redirect_uri")).toBe(
			`${TEST_BASE_URL}/api/auth/callback/line-th`,
		)
		expect(authorization.searchParams.get("scope")).toContain("openid")
	})

	it("does not offer the provider when the channel is not configured", async () => {
		const { auth } = testAuth()
		const response = await auth.handler(
			postJson("/sign-in/social", {
				provider: "line-th",
				callbackURL: `${TEST_BASE_URL}/account/`,
			}),
		)
		expect(response.status).toBe(404)
	})
})
