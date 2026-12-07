import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import { decodeRecoveryKey, encodeRecoveryKey, fromHex, recoveryCheck, toHex } from "./index"

const key = fromHex("00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff")
const encoded = encodeRecoveryKey(key)

describe("recovery key encoding", () => {
	test("writes 56 characters in 14 groups of four, separated by dashes", () => {
		expect(encoded).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){13}[0-9A-HJKMNP-TV-Z]{4}$/)
		expect(encoded.replace(/-/g, "").length).toBe(56)
	})

	test("round-trips every key it encodes", () => {
		for (let seed = 0; seed < 20; seed++) {
			const random = Uint8Array.from({ length: 32 }, (_, i) => (i * 31 + seed * 17 + 5) & 0xff)
			expect(toHex(decodeRecoveryKey(encodeRecoveryKey(random)))).toBe(toHex(random))
		}
	})

	test("the check is the first three bytes of SHA-256 of the key", () => {
		expect(toHex(recoveryCheck(new Uint8Array(32)))).toBe("66687a")
	})

	test("refuses a key that is not 32 bytes", () => {
		expect(codeOf(() => encodeRecoveryKey(new Uint8Array(31)))).toBe("invalid-input")
	})
})

describe("recovery key decoding", () => {
	test("accepts lowercase, spaces, missing dashes and the Crockford aliases", () => {
		const aliased = encoded.replace(/0/g, "O").replace(/1/g, "L").toLowerCase()
		expect(toHex(decodeRecoveryKey(aliased))).toBe(toHex(key))
		expect(toHex(decodeRecoveryKey(encoded.replace(/-/g, " ")))).toBe(toHex(key))
		expect(toHex(decodeRecoveryKey(encoded.replace(/-/g, "")))).toBe(toHex(key))
	})

	test("the I alias maps to 1 as well", () => {
		const ones = encoded.replace(/1/g, "I")
		expect(toHex(decodeRecoveryKey(ones))).toBe(toHex(key))
	})

	test("catches a single-character typo with the check", () => {
		const first = encoded.charAt(0)
		const typo = (first === "2" ? "3" : "2") + encoded.slice(1)
		expect(codeOf(() => decodeRecoveryKey(typo))).toBe("bad-check")
	})

	test("refuses the wrong number of characters", () => {
		expect(codeOf(() => decodeRecoveryKey(encoded.slice(1)))).toBe("bad-length")
		expect(codeOf(() => decodeRecoveryKey(`${encoded}0`))).toBe("bad-length")
	})

	test("refuses a letter that is not in the alphabet", () => {
		const withU = `U${encoded.slice(1)}`
		expect(codeOf(() => decodeRecoveryKey(withU))).toBe("bad-character")
		expect(codeOf(() => decodeRecoveryKey(`!${encoded.slice(1)}`))).toBe("bad-character")
	})
})
