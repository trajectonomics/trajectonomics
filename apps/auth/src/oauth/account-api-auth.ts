/**
 * The requests and tokens the account API tests share: a real signed session cookie, tokens minted
 * by the platform's own jwt plugin, and the answers a refusal must have (ADR 0008 §2).
 */
import { expect } from "bun:test"
import { makeSignature } from "better-auth/crypto"
import type { JWTPayload } from "jose"
import { ACCOUNT_AUDIENCE } from "../core/resources"
import { NOW } from "./account-api-fixtures"
import { TEST_BASE_URL, type TestAuth } from "./test-auth"

/** A GET the auth Worker receives. */
export function request(path: string, headers: Record<string, string> = {}): Request {
	return new Request(`${TEST_BASE_URL}/api/auth${path}`, { headers })
}

/** An `Authorization` header carrying one bearer token. */
export function bearer(value: string): Record<string, string> {
	return { authorization: `Bearer ${value}` }
}

/**
 * A token the platform's own jwt plugin signs, with a custom payload. `signJWT` is a server-only
 * endpoint, so the inferred client API type leaves it out; at runtime `auth.api` carries it.
 */
export async function mint(test: TestAuth, payload: JWTPayload): Promise<string> {
	const api = test.auth.api as unknown as {
		signJWT: (input: { body: { payload: JWTPayload } }) => Promise<{ token: string }>
	}
	const { token } = await api.signJWT({ body: { payload } })
	return token
}

/** The payload a valid account-audience token carries. */
export function accountToken(userId: string, overrides: JWTPayload = {}): JWTPayload {
	return {
		sub: userId,
		aud: ACCOUNT_AUDIENCE,
		azp: "openjot",
		exp: Math.floor(NOW / 1_000) + 900,
		...overrides,
	}
}

/** A signed session cookie, built the way the cookie cache signs it. */
export async function sessionCookie(
	test: TestAuth,
	userId: string,
): Promise<{ cookie: string; token: string }> {
	const ctx = await test.auth.$context
	const session = await ctx.internalAdapter.createSession(userId, false)
	const signature = await makeSignature(session.token, test.env.BETTER_AUTH_SECRET)
	return {
		cookie: `${ctx.authCookies.sessionToken.name}=${session.token}.${signature}`,
		token: session.token,
	}
}

/** The RFC 6750 shape of a refusal. */
export function expectInvalidToken(response: Response): void {
	expect(response.status).toBe(401)
	expect(response.headers.get("www-authenticate")).toBe('Bearer error="invalid_token"')
	expect(response.headers.get("cache-control")).toBe("no-store")
}
