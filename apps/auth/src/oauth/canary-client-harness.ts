/**
 * The helpers the sync canary's Better Auth tests share (ADR 0010): a fresh Ed25519 key pair, a
 * client assertion signed with it, and the token endpoint's form POST. Not a test file.
 */
import { createLocalJWKSet, exportJWK, generateKeyPair, type JWK, SignJWT } from "jose"
import { RELAY_AUDIENCE } from "../core/resources"
import { TEST_BASE_URL, type TestAuth } from "./test-auth"

export const CANARY = "traj-sync-canary"
export const KID = "relay-canary-1"
/** The issuer every platform token carries. */
export const PLATFORM = TEST_BASE_URL
export const TOKEN_ENDPOINT = `${TEST_BASE_URL}/api/auth/oauth2/token`
export const CLIENT_ASSERTION_TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer"

/** The public key `0011_sync_canary_client.sql` commits. Its private half is never in the repo. */
export const COMMITTED_KEY = {
	crv: "Ed25519",
	x: "dOfkTsL4fYSlUC_6VwDuMXE9fLpei7KZhgF_FI9Osag",
	kty: "OKP",
	kid: KID,
	alg: "EdDSA",
	use: "sig",
}

export type PrivateKey = Awaited<ReturnType<typeof generateKeyPair>>["privateKey"]

export type TokenBody = {
	access_token: string
	token_type: string
	expires_in: number
	scope?: string
	refresh_token?: string
}

/** A fresh Ed25519 pair: the private half signs, the public half is what the platform stores. */
export async function freshKey(kid: string = KID): Promise<{ privateKey: PrivateKey; jwk: JWK }> {
	const { publicKey, privateKey } = await generateKeyPair("EdDSA", {
		crv: "Ed25519",
		extractable: true,
	})
	return {
		privateKey,
		jwk: { ...(await exportJWK(publicKey)), kid, alg: "EdDSA", use: "sig" },
	}
}

/** A client assertion (RFC 7523): one use, valid for a minute, for the token endpoint by default. */
export async function assertionFor(
	privateKey: PrivateKey,
	audience: string = TOKEN_ENDPOINT,
): Promise<string> {
	const now = Math.floor(Date.now() / 1000)
	return new SignJWT({})
		.setProtectedHeader({ alg: "EdDSA", kid: KID })
		.setIssuer(CANARY)
		.setSubject(CANARY)
		.setAudience(audience)
		.setIssuedAt(now)
		.setExpirationTime(now + 60)
		.setJti(crypto.randomUUID())
		.sign(privateKey)
}

/** Replaces the seeded canary key with one the test holds, so the test can sign for it. */
export function seedKey(test: TestAuth, jwk: JWK): void {
	test.database
		.query(`update "oauthClient" set "jwks" = ? where "clientId" = ?`)
		.run(JSON.stringify({ keys: [jwk] }), CANARY)
}

/** The canary's grant: its assertion, the relay as the one resource, and the one scope it asks for. */
export function grantFields(
	assertion: string,
	overrides: Record<string, string> = {},
): Record<string, string> {
	return {
		grant_type: "client_credentials",
		client_id: CANARY,
		client_assertion_type: CLIENT_ASSERTION_TYPE,
		client_assertion: assertion,
		resource: RELAY_AUDIENCE,
		scope: "sync:canary",
		...overrides,
	}
}

/** A form POST to the token endpoint, the way a client sends it. */
export function tokenRequest(
	test: TestAuth,
	fields: Record<string, string>,
	query = "",
): Promise<Response> {
	return test.auth.handler(
		new Request(`${TOKEN_ENDPOINT}${query}`, {
			method: "POST",
			headers: {
				"content-type": "application/x-www-form-urlencoded",
				"cf-connecting-ip": "127.0.0.1",
			},
			body: new URLSearchParams(fields).toString(),
		}),
	)
}

/** The OAuth error code a refused request carries (RFC 6749 §5.2). */
export async function errorCode(response: Response): Promise<string | undefined> {
	const body = (await response.json()) as { error?: string }
	return body.error
}

/** The platform's own public keys, read from the endpoint a verifier uses. */
export async function platformKeys(test: TestAuth) {
	const response = await test.auth.handler(new Request(`${TEST_BASE_URL}/api/auth/jwks`))
	return createLocalJWKSet(await response.json())
}
