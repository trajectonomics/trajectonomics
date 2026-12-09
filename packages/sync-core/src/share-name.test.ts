import { describe, expect, test } from "bun:test"
import { isShareName, normalizeShareName } from "./index"

describe("share names (ADR 0010, decision 3)", () => {
	test("a name is one to 64 code points of NFC text, with no edge white space or control", () => {
		expect(isShareName("Ana")).toBe(true)
		expect(isShareName("Å".repeat(64))).toBe(true)
		expect(isShareName("a".repeat(65))).toBe(false)
		expect(isShareName("")).toBe(false)
		expect(isShareName(" Ana")).toBe(false)
		expect(isShareName("Ana\u0007")).toBe(false)
		expect(isShareName("An​a")).toBe(false)
		expect(isShareName("Å")).toBe(false)
		expect(isShareName(7)).toBe(false)
	})

	test("normalizing composes the text to NFC and trims its edges", () => {
		expect(normalizeShareName("  Å  ")).toBe("Å")
	})
})
