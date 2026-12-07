import { describe, expect, test } from "bun:test"
import { codeOf, counter } from "../scripts/test-support"
import { fromHex, hkdf, hmac, open, SUITE_1, SyncError, seal, sha256, toHex, utf8 } from "./index"

const key = counter(32)
const aad = utf8("aad")
const message = utf8("message")

describe("symmetric seal and open", () => {
	test("output is suite ‖ nonce ‖ ciphertext-and-tag, and opens with the same key and AAD", () => {
		const sealed = seal({ key, plaintext: message, aad, random: counter })
		expect(sealed[0]).toBe(SUITE_1)
		expect(sealed.length).toBe(1 + 24 + message.length + 16)
		expect(toHex(open({ key, sealed, aad }))).toBe(toHex(message))
	})

	test("a fixed random source gives fixed output", () => {
		const a = seal({ key, plaintext: message, aad, random: counter })
		const b = seal({ key, plaintext: message, aad, random: counter })
		expect(toHex(a)).toBe(toHex(b))
	})

	test("a random source that returns the wrong length is refused", () => {
		expect(() => seal({ key, plaintext: message, aad, random: () => new Uint8Array(1) })).toThrow(
			/random source/,
		)
	})

	test("rejects a key that is not 32 bytes", () => {
		expect(() =>
			seal({ key: new Uint8Array(31), plaintext: message, aad, random: counter }),
		).toThrow(SyncError)
		expect(() => open({ key: new Uint8Array(31), sealed: new Uint8Array(41), aad })).toThrow(
			SyncError,
		)
	})

	test("fails authentication on a wrong key, a wrong AAD or a flipped byte", () => {
		const sealed = seal({ key, plaintext: message, aad, random: counter })
		const wrongKey = counter(32).map((byte) => byte ^ 1)
		const flipped = Uint8Array.from(sealed)
		flipped[flipped.length - 1] = (flipped[flipped.length - 1] ?? 0) ^ 1
		expect(() => open({ key: wrongKey, sealed, aad })).toThrow(/did not authenticate|authenticate/)
		expect(codeOf(() => open({ key, sealed, aad: utf8("other") }))).toBe("authentication-failed")
		expect(() => open({ key, sealed: flipped, aad })).toThrow(SyncError)
	})

	test("refuses an unknown suite byte and a value shorter than its framing", () => {
		const sealed = seal({ key, plaintext: message, aad, random: counter })
		const unknown = Uint8Array.from(sealed)
		unknown[0] = 0x02
		expect(codeOf(() => open({ key, sealed: unknown, aad }))).toBe("unsupported-suite")
		expect(codeOf(() => open({ key, sealed: new Uint8Array(40), aad }))).toBe(
			"ciphertext-too-short",
		)
	})
})

describe("hashes and derivations", () => {
	test("SHA-256 of 'abc' (FIPS 180-4)", () => {
		expect(toHex(sha256(utf8("abc")))).toBe(
			"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
		)
	})

	test("HMAC-SHA256 of RFC 4231 test case 1", () => {
		expect(toHex(hmac(new Uint8Array(20).fill(0x0b), utf8("Hi There")))).toBe(
			"b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7",
		)
	})

	test("HKDF-SHA256 of RFC 5869 test case 1", () => {
		const okm = hkdf({
			ikm: new Uint8Array(22).fill(0x0b),
			salt: fromHex("000102030405060708090a0b0c"),
			info: fromHex("f0f1f2f3f4f5f6f7f8f9"),
			length: 42,
		})
		expect(toHex(okm)).toBe(
			"3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865",
		)
	})

	test("an empty salt is accepted and differs from a non-empty one", () => {
		const none = hkdf({ ikm: key, salt: new Uint8Array(0), info: aad, length: 32 })
		const salted = hkdf({ ikm: key, salt: aad, info: aad, length: 32 })
		expect(toHex(none)).not.toBe(toHex(salted))
	})
})
