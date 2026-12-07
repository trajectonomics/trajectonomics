import { describe, expect, test } from "bun:test"
import { SyncError } from "./errors"
import { concat, drawBytes, equalBytes, expectLength, fromHex, toHex, u32be, utf8 } from "./index"

describe("bytes", () => {
	test("utf8 encodes text as UTF-8", () => {
		expect(toHex(utf8("é€"))).toBe("c3a9e282ac")
	})

	test("concat joins parts in order and accepts none", () => {
		expect(toHex(concat(Uint8Array.of(1), new Uint8Array(0), Uint8Array.of(2, 3)))).toBe("010203")
		expect(concat().length).toBe(0)
	})

	test("u32be writes big-endian and rejects out-of-range input", () => {
		expect(toHex(u32be(1))).toBe("00000001")
		expect(toHex(u32be(0xffffffff))).toBe("ffffffff")
		expect(() => u32be(-1)).toThrow(SyncError)
		expect(() => u32be(0x100000000)).toThrow(SyncError)
		expect(() => u32be(1.5)).toThrow(SyncError)
	})

	test("drawBytes returns exactly the requested length and rejects a short source", () => {
		expect(drawBytes(() => new Uint8Array(4), 4).length).toBe(4)
		expect(() => drawBytes(() => new Uint8Array(3), 4)).toThrow(/random source/)
		expect(() => drawBytes(() => [1, 2] as unknown as Uint8Array, 2)).toThrow(SyncError)
	})

	test("toHex and fromHex round-trip, accept uppercase, and reject bad input", () => {
		expect(fromHex("00ff1A")).toEqual(Uint8Array.of(0, 255, 26))
		expect(toHex(fromHex("abcdef"))).toBe("abcdef")
		expect(() => fromHex("abc")).toThrow(SyncError)
		expect(() => fromHex("zz")).toThrow(SyncError)
	})

	test("equalBytes compares lengths and every byte", () => {
		expect(equalBytes(Uint8Array.of(1, 2), Uint8Array.of(1, 2))).toBe(true)
		expect(equalBytes(Uint8Array.of(1, 2), Uint8Array.of(1, 3))).toBe(false)
		expect(equalBytes(Uint8Array.of(1), Uint8Array.of(1, 2))).toBe(false)
	})

	test("expectLength returns the bytes or throws invalid-input", () => {
		expect(expectLength("x", Uint8Array.of(1), 1).length).toBe(1)
		expect(() => expectLength("x", Uint8Array.of(1), 2)).toThrow(/x must be 2 bytes/)
	})
})
