import { describe, expect, test } from "bun:test"
import { randomHex, randomPassphrase, randomTag } from "./random"
import { WORDS } from "./words"

describe("random values", () => {
	test("a sync password is six words from the list and four digits, long enough for OpenJot's rule", () => {
		const phrase = randomPassphrase(6)
		const parts = phrase.split("-")
		const digits = parts.pop() ?? ""
		expect(parts).toHaveLength(6)
		expect(digits).toMatch(/^\d{4}$/)
		for (const word of parts) expect(WORDS).toContain(word)
		expect(phrase.length).toBeGreaterThanOrEqual(12)
	})

	test("the word list has no repeats and only plain lowercase words", () => {
		expect(new Set(WORDS).size).toBe(WORDS.length)
		for (const word of WORDS) expect(word).toMatch(/^[a-z]+$/)
	})

	test("hex and tags have the asked length, and tags are uppercase letters and digits", () => {
		expect(randomHex(32)).toMatch(/^[0-9a-f]{64}$/)
		expect(randomTag(12)).toMatch(/^[A-Z2-9]{12}$/)
	})
})
