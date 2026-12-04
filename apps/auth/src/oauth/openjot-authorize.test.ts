/**
 * The OpenJot client against the real Better Auth instance. The request is the one the Android app
 * makes: authorization code with PKCE, the RFC 8252 private-use callback on our own reverse domain,
 * and the account resource. The seeded rows come from `migrations/0007_openjot_client.sql`, so this
 * also proves the migration the generator writes.
 */
import { describe, expect, it } from "bun:test"
import { ACCOUNT_AUDIENCE } from "../core/resources"
import { TEST_BASE_URL, testAuth } from "./test-auth"

const REDIRECT_URI = "com.trajectonomics.openjot:/oauth/callback"
const CODE_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"

function authorizeUrl(overrides: Record<string, string> = {}): string {
	const params = new URLSearchParams({
		client_id: "openjot",
		redirect_uri: REDIRECT_URI,
		response_type: "code",
		code_challenge_method: "S256",
		code_challenge: CODE_CHALLENGE,
		state: "openjot-state",
		scope: "openid profile offline_access",
		resource: ACCOUNT_AUDIENCE,
		...overrides,
	})
	return `${TEST_BASE_URL}/api/auth/oauth2/authorize?${params}`
}

describe("the OpenJot client", () => {
	it("accepts its private-use redirect scheme and continues to sign-in", async () => {
		const { auth } = testAuth()
		const response = await auth.handler(new Request(authorizeUrl()))

		expect(response.status).toBe(302)
		const location = new URL(response.headers.get("location") ?? "", TEST_BASE_URL)
		expect(location.pathname).toBe("/sign-in")
		expect(location.searchParams.get("error")).toBeNull()
		// The signed flow the sign-in page will resume carries every parameter the app sent.
		expect(location.searchParams.get("client_id")).toBe("openjot")
		expect(location.searchParams.get("redirect_uri")).toBe(REDIRECT_URI)
		expect(location.searchParams.get("code_challenge_method")).toBe("S256")
		expect(location.searchParams.get("resource")).toBe(ACCOUNT_AUDIENCE)
		expect(location.searchParams.get("sig")).not.toBeNull()
	})

	it("rejects a redirect URI the client does not register", async () => {
		const { auth } = testAuth()
		const response = await auth.handler(
			new Request(authorizeUrl({ redirect_uri: "https://evil.test/cb" })),
		)

		expect(response.status).toBe(302)
		const location = new URL(response.headers.get("location") ?? "", TEST_BASE_URL)
		expect(location.pathname).toBe("/sign-in/")
		expect(location.searchParams.get("error")).toBe("invalid_redirect")
	})

	it("rejects a resource the client is not linked to", async () => {
		const { auth } = testAuth()
		const response = await auth.handler(
			new Request(authorizeUrl({ resource: "https://relay.trajectonomics.com" })),
		)

		expect(response.status).toBe(302)
		const location = new URL(response.headers.get("location") ?? REDIRECT_URI)
		expect(location.searchParams.get("error")).not.toBeNull()
	})
})
