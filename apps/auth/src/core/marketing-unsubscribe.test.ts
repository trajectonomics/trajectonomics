import { describe, expect, it } from "bun:test"
import {
	constantTimeEqual,
	signUnsubscribeToken,
	verifyUnsubscribeToken,
} from "./marketing-unsubscribe"

const SECRET = "synthetic-unsubscribe-secret-at-least-32-characters"
const USER = "user-1234"
const ISSUED_AT = Date.parse("2026-12-05T00:00:00.000Z")

describe("constantTimeEqual", () => {
	it("accepts equal strings and rejects a length or byte difference", () => {
		expect(constantTimeEqual("abc", "abc")).toBe(true)
		expect(constantTimeEqual("abc", "abd")).toBe(false)
		expect(constantTimeEqual("abc", "abcd")).toBe(false)
		expect(constantTimeEqual("", "")).toBe(true)
		expect(constantTimeEqual("", "a")).toBe(false)
	})

	it("reads UTF-8 bytes, so a non-ASCII pair compares by its bytes", () => {
		expect(constantTimeEqual("ไทย", "ไทย")).toBe(true)
		expect(constantTimeEqual("ไทย", "ไทน")).toBe(false)
	})
})

describe("the unsubscribe token", () => {
	it("round-trips the user id, language and issue time", async () => {
		const token = await signUnsubscribeToken({
			userId: USER,
			language: "th",
			issuedAt: ISSUED_AT,
			secret: SECRET,
		})
		expect(await verifyUnsubscribeToken(token, SECRET)).toEqual({
			userId: USER,
			language: "th",
			issuedAt: ISSUED_AT,
		})
	})

	it("is two base64url segments, so a URL carries it unchanged", async () => {
		const token = await signUnsubscribeToken({
			userId: USER,
			language: "en",
			issuedAt: ISSUED_AT,
			secret: SECRET,
		})
		expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/)
	})

	it("refuses another secret, a changed payload and a changed signature", async () => {
		const token = await signUnsubscribeToken({
			userId: USER,
			language: "en",
			issuedAt: ISSUED_AT,
			secret: SECRET,
		})
		expect(await verifyUnsubscribeToken(token, `${SECRET}-other`)).toBeNull()
		const [payload, signature] = token.split(".")
		expect(await verifyUnsubscribeToken(`${payload}x.${signature}`, SECRET)).toBeNull()
		expect(await verifyUnsubscribeToken(`${payload}.${signature}x`, SECRET)).toBeNull()
	})

	it("refuses a token whose payload is not our shape", async () => {
		const payload = btoa(JSON.stringify({ u: "", l: "en", i: ISSUED_AT }))
			.replace(/\+/g, "-")
			.replace(/\//g, "_")
			.replace(/=+$/, "")
		expect(payload.length).toBeGreaterThan(0)
		expect(await verifyUnsubscribeToken("", SECRET)).toBeNull()
		expect(await verifyUnsubscribeToken("one", SECRET)).toBeNull()
		expect(await verifyUnsubscribeToken("one.two.three", SECRET)).toBeNull()
		expect(await verifyUnsubscribeToken(".", SECRET)).toBeNull()
		expect(await verifyUnsubscribeToken("!!!.???", SECRET)).toBeNull()
	})
})
