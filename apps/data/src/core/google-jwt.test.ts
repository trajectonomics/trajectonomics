import { describe, expect, test } from "bun:test"
import {
	base64url,
	GOOGLE_TOKEN_URL,
	GoogleJwtError,
	jwtSigningInput,
	PLAY_STORAGE_SCOPE,
	pemToPkcs8,
	serviceAccountKey,
} from "./google-jwt"

function decodeBase64UrlJson(part: string): unknown {
	const padded = part.replaceAll("-", "+").replaceAll("_", "/")
	const pad = (4 - (padded.length % 4)) % 4
	return JSON.parse(atob(`${padded}${"=".repeat(pad)}`))
}

const SYNTHETIC_PEM = "-----BEGIN PRIVATE KEY-----\nAQIDBA==\n-----END PRIVATE KEY-----\n"

describe("google-jwt", () => {
	test("builds header and claims with the constant token URL even when token_uri differs", () => {
		const json = JSON.stringify({
			client_email: "synthetic-reader@example.invalid",
			private_key: SYNTHETIC_PEM,
			private_key_id: "synthetic-kid-1",
			token_uri: "https://evil.example.invalid/token",
		})
		const key = serviceAccountKey(json)
		const input = jwtSigningInput(key, 1_796_500_000)
		const parts = input.split(".")
		expect(parts).toHaveLength(2)
		expect(decodeBase64UrlJson(parts[0] ?? "")).toEqual({
			alg: "RS256",
			typ: "JWT",
			kid: "synthetic-kid-1",
		})
		expect(decodeBase64UrlJson(parts[1] ?? "")).toEqual({
			iss: "synthetic-reader@example.invalid",
			scope: PLAY_STORAGE_SCOPE,
			aud: GOOGLE_TOKEN_URL,
			iat: 1_796_500_000,
			exp: 1_796_500_600,
		})
	})

	test("throws when client_email is missing and never leaks key text in the message", () => {
		const secretMarker = "SYNTHETIC_SECRET_MARKER_DO_NOT_LEAK"
		const json = JSON.stringify({
			private_key: `-----BEGIN PRIVATE KEY-----\n${secretMarker}\n-----END PRIVATE KEY-----`,
			private_key_id: "synthetic-kid-2",
		})
		let caught: unknown
		try {
			serviceAccountKey(json)
		} catch (error) {
			caught = error
		}
		expect(caught).toBeInstanceOf(GoogleJwtError)
		expect((caught as Error).message).not.toContain(secretMarker)
		expect((caught as Error).message).not.toContain("synthetic-kid-2")
	})

	test("decodes PKCS#8 PEM to DER bytes and round-trips base64url", () => {
		const bytes = pemToPkcs8(SYNTHETIC_PEM)
		expect([...bytes]).toEqual([1, 2, 3, 4])
		expect(base64url(bytes)).toBe("AQIDBA")
	})
})
