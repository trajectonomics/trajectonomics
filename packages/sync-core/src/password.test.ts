import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import {
	clampArgon2Params,
	deriveArgon2Key,
	encodeArgon2Params,
	fromHex,
	SUITE_1_ARGON2,
	toHex,
	utf8,
} from "./index"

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
})

describe("deriveArgon2Key", () => {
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

	test("encodes the password as UTF-8 bytes", async () => {
		const text = "pässword €"
		const fromString = await deriveArgon2Key({ password: text, salt, params: SMALL })
		expect(utf8(text).length).toBeGreaterThan(text.length)
		expect(fromString.length).toBe(32)
	})
})
