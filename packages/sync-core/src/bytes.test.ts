import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import {
	concat,
	drawBytes,
	equalBytes,
	expectLength,
	fromHex,
	isWellFormed,
	lengthPrefixed,
	toHex,
	u32be,
	utf8,
} from "./bytes"
import { SyncError } from "./errors"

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

	test("lengthPrefixed writes a u16 big-endian byte length, then the UTF-8 bytes", () => {
		expect(toHex(lengthPrefixed("abc"))).toBe("0003616263")
		expect(toHex(lengthPrefixed("é"))).toBe("0002c3a9")
		expect(toHex(lengthPrefixed(""))).toBe("0000")
	})

	test("lengthPrefixed keeps 'abc6' ‖ '5536' apart from 'abc' ‖ '65536'", () => {
		const a = concat(lengthPrefixed("abc6"), utf8("5536:3:1"))
		const b = concat(lengthPrefixed("abc"), utf8("65536:3:1"))
		expect(toHex(a)).not.toBe(toHex(b))
	})

	test("lengthPrefixed accepts 65535 bytes and refuses 65536, or a lone surrogate", () => {
		expect(lengthPrefixed("a".repeat(65535)).length).toBe(65537)
		expect(codeOf(() => lengthPrefixed("a".repeat(65536)))).toBe("invalid-input")
		expect(codeOf(() => lengthPrefixed("\ud800"))).toBe("invalid-input")
	})

	test("isWellFormed refuses a lone high or low surrogate, and accepts a surrogate pair", () => {
		expect(isWellFormed("a\u{1f600}")).toBe(true)
		expect(isWellFormed("\ud800a")).toBe(false)
		expect(isWellFormed("a\udc00")).toBe(false)
	})
})
