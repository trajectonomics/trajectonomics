import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import { fromHex, fromLowerHex, toHex } from "./bytes"

describe("fromLowerHex (ADR 0011, decision 4)", () => {
	test("reads lowercase hex of even length, as fromHex does", () => {
		expect(toHex(fromLowerHex("00ff10ab"))).toBe("00ff10ab")
		expect(fromLowerHex("00ff10ab")).toEqual(fromHex("00ff10ab"))
	})

	test("refuses an uppercase digit as bad-character, where fromHex reads it", () => {
		expect(fromHex("00FF")).toEqual(Uint8Array.of(0, 255))
		expect(codeOf(() => fromLowerHex("00FF"))).toBe("bad-character")
		expect(codeOf(() => fromLowerHex("0a0B"))).toBe("bad-character")
	})

	test("keeps fromHex's codes for odd length and for a character that is not hex", () => {
		expect(codeOf(() => fromLowerHex("abc"))).toBe("invalid-input")
		expect(codeOf(() => fromLowerHex("zz"))).toBe("invalid-input")
		expect(codeOf(() => fromLowerHex("AZ"))).toBe("invalid-input")
		expect(codeOf(() => fromLowerHex("A"))).toBe("invalid-input")
	})
})
