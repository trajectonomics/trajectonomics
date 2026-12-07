import { describe, expect, test } from "bun:test"
import { compareUtf8 } from "./order"

describe("compareUtf8", () => {
	test("orders by UTF-8 bytes, so an astral character sorts after a BMP one, unlike JavaScript's <", () => {
		expect("Ａ" > "😀").toBe(true)
		expect(compareUtf8("Ａ", "😀")).toBe(-1)
		expect(compareUtf8("😀", "Ａ")).toBe(1)
	})

	test("equal strings are 0, and a prefix sorts first", () => {
		expect(compareUtf8("abc", "abc")).toBe(0)
		expect(compareUtf8("ab", "abc")).toBe(-1)
		expect(compareUtf8("abc", "ab")).toBe(1)
		expect(compareUtf8("b", "a")).toBe(1)
	})
})
