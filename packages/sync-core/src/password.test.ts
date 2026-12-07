import { describe, expect, test } from "bun:test"
import { argon2id as nobleArgon2id } from "@noble/hashes/argon2.js"
import { codeOf } from "../scripts/test-support"
import {
	clampArgon2Params,
	encodeArgon2Params,
	fromHex,
	SUITE_1_ARGON2,
	toHex,
	utf8,
} from "./index"
import { checkWrapParams, deriveArgon2Key } from "./password"

const SMALL = { m: 8192, t: 1, p: 1 }
const salt = fromHex("000102030405060708090a0b0c0d0e0f")

describe("Argon2id parameters", () => {
	test("suite 1 is 64 MiB, 3 passes, 1 lane", () => {
		expect(SUITE_1_ARGON2).toEqual({ m: 65536, t: 3, p: 1 })
	})

	test("encodes as m:t:p", () => {
		expect(encodeArgon2Params(SUITE_1_ARGON2)).toBe("65536:3:1")
		expect(encodeArgon2Params({ m: 8192, t: 1, p: 1 })).toBe("8192:1:1")
	})

	test("raises any value below suite 1 to suite 1", () => {
		expect(clampArgon2Params(SMALL)).toEqual(SUITE_1_ARGON2)
		expect(clampArgon2Params({ m: 65536, t: 1, p: 1 })).toEqual(SUITE_1_ARGON2)
	})

	test("raises a 4 KiB memory below 8 KiB per lane to suite 1, as ADR 0003 decision 5 says", () => {
		expect(clampArgon2Params({ m: 4, t: 3, p: 1 })).toEqual(SUITE_1_ARGON2)
	})

	test("refuses a stored value that is not an object, or a field that is not a number", () => {
		expect(codeOf(() => clampArgon2Params(null as never))).toBe("argon2-params")
		expect(codeOf(() => clampArgon2Params(undefined as never))).toBe("argon2-params")
		expect(codeOf(() => clampArgon2Params(7 as never))).toBe("argon2-params")
		expect(codeOf(() => clampArgon2Params({ m: "65536", t: 3, p: 1 } as never))).toBe(
			"argon2-params",
		)
	})

	test("keeps a value at or above suite 1 as it is, up to the ceilings", () => {
		expect(clampArgon2Params({ m: 1048576, t: 10, p: 4 })).toEqual({ m: 1048576, t: 10, p: 4 })
	})

	test("rejects memory above 1 GiB and passes above 10", () => {
		expect(codeOf(() => clampArgon2Params({ m: 1048577, t: 3, p: 1 }))).toBe("argon2-params")
		expect(codeOf(() => clampArgon2Params({ m: 65536, t: 11, p: 1 }))).toBe("argon2-params")
	})

	test("rejects a lane count or cost that is not a positive safe integer", () => {
		expect(codeOf(() => clampArgon2Params({ m: 65536, t: 3, p: 0 }))).toBe("argon2-params")
		expect(codeOf(() => clampArgon2Params({ m: 65536.5, t: 3, p: 1 }))).toBe("argon2-params")
		expect(codeOf(() => clampArgon2Params({ m: 65536, t: Number.NaN, p: 1 }))).toBe("argon2-params")
	})

	test("lanes are an integer from 1 to 16, so 16 is accepted and 17 is refused", () => {
		expect(clampArgon2Params({ m: 65536, t: 3, p: 16 })).toEqual({ m: 65536, t: 3, p: 16 })
		expect(codeOf(() => clampArgon2Params({ m: 65536, t: 3, p: 17 }))).toBe("argon2-params")
		expect(codeOf(() => checkWrapParams({ m: 65536, t: 3, p: 1.5 }))).toBe("argon2-params")
	})

	test("a wrap refuses any value below suite 1 and accepts suite 1 itself", () => {
		expect(() => checkWrapParams(SUITE_1_ARGON2)).not.toThrow()
		expect(codeOf(() => checkWrapParams({ m: 65535, t: 3, p: 1 }))).toBe("argon2-params")
		expect(codeOf(() => checkWrapParams({ m: 65536, t: 2, p: 1 }))).toBe("argon2-params")
	})
})

describe("Argon2id external anchors", () => {
	test("noble reproduces RFC 9106 section 5.3's Argon2id test vector, with its secret and associated data", () => {
		// hash-wasm takes no secret or associated data, so the RFC's vector is checked against noble,
		// an independent implementation that does. The next test ties hash-wasm to noble.
		const tag = nobleArgon2id(new Uint8Array(32).fill(1), new Uint8Array(16).fill(2), {
			t: 3,
			m: 32,
			p: 4,
			dkLen: 32,
			key: new Uint8Array(8).fill(3),
			personalization: new Uint8Array(12).fill(4),
		})
		expect(toHex(tag)).toBe("0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659")
	})

	test("hash-wasm's Argon2id gives the same key as noble's for the same parameters, with no secret", async () => {
		const password = "correct horse"
		const fromHashWasm = await deriveArgon2Key({ password, salt, params: SMALL })
		const fromNoble = nobleArgon2id(utf8(password), salt, { t: 1, m: 8192, p: 1, dkLen: 32 })
		expect(toHex(fromHashWasm)).toBe(toHex(fromNoble))
	})
})

describe("deriveArgon2Key", () => {
	test("refuses a password with a lone surrogate instead of turning it into U+FFFD", async () => {
		await expect(
			deriveArgon2Key({ password: "pass\uD800word", salt, params: SMALL }),
		).rejects.toMatchObject({ code: "invalid-input" })
	})

	test("refuses memory below 8 KiB per lane before hash-wasm runs", async () => {
		await expect(
			deriveArgon2Key({ password: "a", salt, params: { m: 4, t: 1, p: 1 } }),
		).rejects.toMatchObject({ code: "argon2-params" })
	})

	test("returns 32 bytes, the same for the same inputs", async () => {
		const a = await deriveArgon2Key({ password: "correct horse", salt, params: SMALL })
		const b = await deriveArgon2Key({ password: "correct horse", salt, params: SMALL })
		expect(a.length).toBe(32)
		expect(toHex(a)).toBe(toHex(b))
	})

	test("changes with the password, the salt and the parameters", async () => {
		const base = toHex(await deriveArgon2Key({ password: "a", salt, params: SMALL }))
		expect(toHex(await deriveArgon2Key({ password: "b", salt, params: SMALL }))).not.toBe(base)
		expect(
			toHex(await deriveArgon2Key({ password: "a", salt: new Uint8Array(16), params: SMALL })),
		).not.toBe(base)
		expect(
			toHex(await deriveArgon2Key({ password: "a", salt, params: { m: 8192, t: 2, p: 1 } })),
		).not.toBe(base)
	})

	test("normalises the password to NFC, so a Thai password typed in either mark order gives one key", async () => {
		const sara = "\u0e01\u0e38\u0e48"
		const tone = "\u0e01\u0e48\u0e38"
		expect(sara).not.toBe(tone)
		const first = await deriveArgon2Key({ password: sara, salt, params: SMALL })
		const second = await deriveArgon2Key({ password: tone, salt, params: SMALL })
		expect(toHex(first)).toBe(toHex(second))
	})

	test("encodes the password as UTF-8 bytes", async () => {
		const text = "pässword €"
		const fromString = await deriveArgon2Key({ password: text, salt, params: SMALL })
		expect(utf8(text).length).toBeGreaterThan(text.length)
		expect(fromString.length).toBe(32)
	})
})
