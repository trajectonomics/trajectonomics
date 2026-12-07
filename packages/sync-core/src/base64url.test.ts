import { describe, expect, test } from "bun:test"
import { fromBase64url, toBase64url } from "./index"

describe("unpadded base64url", () => {
	test("round-trips every length from 0 to 9 bytes, with no padding", () => {
		for (let length = 0; length < 10; length++) {
			const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + 250) & 0xff)
			const text = toBase64url(bytes)
			expect(text).not.toContain("=")
			expect(fromBase64url(text)).toEqual(bytes)
		}
	})

	test("the alphabet is URL-safe: '-' and '_' appear where '+' and '/' would", () => {
		expect(toBase64url(Uint8Array.of(0xfb, 0xff))).toBe("-_8")
	})

	test("refuses characters outside the alphabet, and a non-canonical spelling", () => {
		expect(fromBase64url("ab+c")).toBeUndefined()
		expect(fromBase64url("A")).toBeUndefined()
		expect(fromBase64url("AB")).toBeUndefined()
		expect(fromBase64url("AA")).toEqual(Uint8Array.of(0))
	})
})
