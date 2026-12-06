/**
 * The `openjot` client's own requests, as `PlatformAuth.kt` sends them: PKCE S256, the RFC 8252
 * private-use redirect, the account resource and form bodies. A browser check drives the consent
 * page; everything else goes through here, so the check proves the API with real tokens and never
 * with one `signJWT` minted (ADR 0007 §1, ADR 0008 §2).
 */
import { createHash, randomBytes } from "node:crypto"
import { type APIRequestContext, expect } from "@playwright/test"
import { ACCOUNT_AUDIENCE } from "../src/core/resources"
import { BASE_URL } from "./base-url"

export const CLIENT_ID = "openjot"
export const REDIRECT_URI = "com.trajectonomics.openjot:/oauth/callback"

export type Tokens = {
	readonly access_token: string
	readonly refresh_token: string
	readonly id_token?: string
}

/** A PKCE pair and the authorize path the app opens with it. */
export function signIn(state: string): { verifier: string; path: string } {
	const verifier = randomBytes(32).toString("base64url")
	const params = new URLSearchParams({
		client_id: CLIENT_ID,
		response_type: "code",
		redirect_uri: REDIRECT_URI,
		scope: "openid profile offline_access",
		resource: ACCOUNT_AUDIENCE,
		code_challenge: createHash("sha256").update(verifier).digest("base64url"),
		code_challenge_method: "S256",
		state,
	})
	return { verifier, path: `/api/auth/oauth2/authorize?${params.toString()}` }
}

/** The app's form-body token POST, with the access and refresh tokens every sign-in must get. */
export async function token(
	request: APIRequestContext,
	fields: Record<string, string>,
): Promise<Tokens> {
	const response = await request.post(`${BASE_URL}/api/auth/oauth2/token`, {
		form: fields,
		headers: { origin: BASE_URL },
	})
	const text = await response.text()
	expect(response.ok(), text).toBe(true)
	const answer = JSON.parse(text) as Tokens
	expect(answer.access_token.length, text).toBeGreaterThan(0)
	expect(answer.refresh_token ?? "", text).not.toBe("")
	return answer
}

/** Redeems an authorization code with the verifier that made its challenge. */
export function exchange(
	request: APIRequestContext,
	code: string,
	verifier: string,
): Promise<Tokens> {
	return token(request, {
		grant_type: "authorization_code",
		code,
		redirect_uri: REDIRECT_URI,
		client_id: CLIENT_ID,
		code_verifier: verifier,
		resource: ACCOUNT_AUDIENCE,
	})
}

/** Follows the authorize answer by hand to the app's private scheme and returns its code. */
export async function authorizeCode(request: APIRequestContext, path: string): Promise<string> {
	let url = new URL(path, BASE_URL)
	for (let hop = 0; hop < 5; hop += 1) {
		const response = await request.get(url.toString(), {
			maxRedirects: 0,
			headers: { origin: BASE_URL },
		})
		const location = response.headers()["location"]
		if (location === undefined) throw new Error(`${url} answered ${response.status()}`)
		// A browser cannot load the app's redirect, so this loop is what follows it.
		const next = new URL(location, url)
		const code = appRedirectCode(next)
		if (code !== null) return code
		if (next.origin !== url.origin) throw new Error(`${url} sent us to ${next}`)
		url = next
	}
	throw new Error(`${path} never reached the app's redirect`)
}

/** The code in the app's private-scheme redirect, or null on a redirect the provider still owns. */
function appRedirectCode(url: URL): string | null {
	if (url.protocol !== "com.trajectonomics.openjot:") return null
	const code = url.searchParams.get("code")
	if (code === null || code === "") throw new Error(`the app's redirect carried no code: ${url}`)
	return code
}

/** One read the app makes, with the exact answer the account API promises. */
export async function countSignIns(
	request: APIRequestContext,
	accessToken: string,
	liveSignIns: number,
): Promise<void> {
	const response = await request.get(`${BASE_URL}/api/auth/account/sign-ins`, {
		headers: { authorization: `Bearer ${accessToken}` },
	})
	const text = await response.text()
	expect(response.status(), text).toBe(200)
	expect(response.headers()["cache-control"]).toBe("no-store")
	expect(JSON.parse(text)).toEqual({ clientId: CLIENT_ID, liveSignIns })
}
