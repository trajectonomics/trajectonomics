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

	test("a probe at the Unicode pin is refused: U+13439, Format (Cf), assigned in Unicode 15.0", () => {
		// U+13439 EGYPTIAN HIEROGLYPH INSERT AT MIDDLE: category Cf, assigned in Unicode 15.0, the newest Cf
		// assigned at or before the pinned Unicode 16.0.0 (no Cf was added in 15.1 or 16.0.0). Tables older
		// than 15.0 read it as unassigned (Cn) and would accept the name, so this fails on a drift below the pin.
		expect(isShareName("A\u{13439}na")).toBe(false)
	})

	test("normalizing composes the text to NFC and trims its edges", () => {
		expect(normalizeShareName("  Å  ")).toBe("Å")
	})
})
