import { describe, expect, test } from "bun:test"
import { claudeCredential, openCodeCredential } from "../src/quota/credentials"
import { antigravityCredential } from "../src/quota/credentials-extra"
import { grokCredential } from "../src/quota/credentials-grok"

const NOW = Date.parse("2026-11-27T14:00:00.000Z")
const TOKEN = "synthetic-claude-token"

function claudeFile(expiresAt: number): string {
	return JSON.stringify({ claudeAiOauth: { accessToken: TOKEN, expiresAt } })
}

describe("claudeCredential", () => {
	test("reports a missing file", () => {
		expect(claudeCredential(null, NOW)).toEqual({ ok: false, reason: "missing" })
	})

	test("reports an expired token without exposing it", () => {
		const credential = claudeCredential(claudeFile(NOW - 1), NOW)
		expect(credential).toEqual({ ok: false, reason: "expired" })
		expect(JSON.stringify(credential)).not.toContain(TOKEN)
	})

	test("accepts a token that is still valid", () => {
		expect(claudeCredential(claudeFile(NOW + 60_000), NOW)).toEqual({ ok: true, token: TOKEN })
	})

	test("reports a malformed file", () => {
		expect(claudeCredential("{", NOW)).toEqual({ ok: false, reason: "malformed" })
		expect(claudeCredential('{"claudeAiOauth":{}}', NOW)).toEqual({
			ok: false,
			reason: "malformed",
		})
	})
})

describe("openCodeCredential", () => {
	test("reports a missing file", () => {
		expect(openCodeCredential(null)).toEqual({ ok: false, reason: "missing" })
	})

	test("reads the OpenCode Go key", () => {
		const contents = JSON.stringify({ "opencode-go": { key: "synthetic-opencode-key" } })
		expect(openCodeCredential(contents)).toEqual({ ok: true, token: "synthetic-opencode-key" })
	})

	test("reports a malformed or empty key", () => {
		expect(openCodeCredential("not json")).toEqual({ ok: false, reason: "malformed" })
		expect(openCodeCredential('{"opencode-go":{"key":""}}')).toEqual({
			ok: false,
			reason: "malformed",
		})
	})
})

function syntheticJwt(expSeconds: number): string {
	const header = Buffer.from(JSON.stringify({ alg: "HS256" })).toString("base64url")
	const payload = Buffer.from(JSON.stringify({ exp: expSeconds })).toString("base64url")
	return `${header}.${payload}.sig`
}

describe("antigravityCredential", () => {
	test("reports missing, expired, valid and malformed tokens", () => {
		expect(antigravityCredential(null, NOW)).toEqual({ ok: false, reason: "missing" })
		const expired = JSON.stringify({
			token: { access_token: "synthetic-ag", expiry: "2026-11-27T13:59:59.000Z" },
		})
		expect(antigravityCredential(expired, NOW)).toEqual({ ok: false, reason: "expired" })
		const valid = JSON.stringify({
			token: { access_token: "synthetic-ag", expiry: "2026-11-27T14:30:00.000Z" },
		})
		expect(antigravityCredential(valid, NOW)).toEqual({ ok: true, token: "synthetic-ag" })
		expect(antigravityCredential('{"token":{"access_token":"synthetic-ag"}}', NOW)).toEqual({
			ok: true,
			token: "synthetic-ag",
		})
		expect(antigravityCredential('{"token":{"access_token":"x","expiry":"bad"}}', NOW)).toEqual({
			ok: false,
			reason: "malformed",
		})
	})
})

function grokFile(session: Record<string, unknown> | null): string {
	return JSON.stringify({
		"some::other": { key: "synthetic-other" },
		...(session === null ? {} : { "cursor::session": session }),
	})
}

describe("grokCredential", () => {
	test("reports a missing file and a file without the session entry", () => {
		expect(grokCredential(null, NOW)).toEqual({ ok: false, reason: "missing" })
		expect(grokCredential(grokFile(null), NOW)).toEqual({ ok: false, reason: "missing" })
		expect(grokCredential("not json", NOW)).toEqual({ ok: false, reason: "missing" })
	})

	test("reads the session key without exposing the refresh token", () => {
		const contents = grokFile({
			key: "synthetic-grok-key",
			auth_mode: "oidc",
			expires_at: "2026-11-27T14:30:00Z",
			refresh_token: "synthetic-refresh-token",
		})
		const credential = grokCredential(contents, NOW)
		expect(credential).toEqual({ ok: true, token: "synthetic-grok-key" })
		expect(JSON.stringify(credential)).not.toContain("synthetic-refresh-token")
	})

	test("reports expires_at before it falls back to the JWT's own expiry", () => {
		const future = Math.floor(NOW / 1000) + 60
		const past = Math.floor(NOW / 1000) - 60
		const expiredByField = grokFile({
			key: syntheticJwt(future),
			expires_at: "2026-11-27T13:59:59Z",
		})
		expect(grokCredential(expiredByField, NOW)).toEqual({ ok: false, reason: "expired" })
		const validByField = grokFile({ key: syntheticJwt(past), expires_at: "2026-11-27T14:30:00Z" })
		expect(grokCredential(validByField, NOW)).toEqual({ ok: true, token: syntheticJwt(past) })
	})

	test("falls back to the JWT exp when expires_at is absent or unparsable", () => {
		const past = Math.floor(NOW / 1000) - 60
		const future = Math.floor(NOW / 1000) + 60
		expect(grokCredential(grokFile({ key: syntheticJwt(past) }), NOW)).toEqual({
			ok: false,
			reason: "expired",
		})
		expect(grokCredential(grokFile({ key: syntheticJwt(future) }), NOW)).toEqual({
			ok: true,
			token: syntheticJwt(future),
		})
		expect(grokCredential(grokFile({ key: syntheticJwt(past), expires_at: "bad" }), NOW)).toEqual({
			ok: false,
			reason: "expired",
		})
	})

	test("reports a session entry without a usable key as malformed", () => {
		expect(grokCredential(grokFile({ key: "" }), NOW)).toEqual({ ok: false, reason: "malformed" })
		expect(grokCredential(grokFile({ key: 42 }), NOW)).toEqual({ ok: false, reason: "malformed" })
		expect(grokCredential(JSON.stringify({ "cursor::session": "synthetic" }), NOW)).toEqual({
			ok: false,
			reason: "malformed",
		})
	})
})
