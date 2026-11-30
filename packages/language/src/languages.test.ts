import { describe, expect, it } from "bun:test"
import { COUNTRIES, isLanguage, LANGUAGES } from "./languages"

describe("the Languages the rule speaks", () => {
	it("lists English and Thai, frozen", () => {
		expect(LANGUAGES).toEqual(["en", "th"])
		expect(Object.isFrozen(LANGUAGES)).toBe(true)
	})

	it("names only a Language the rule speaks", () => {
		expect(isLanguage("en")).toBe(true)
		expect(isLanguage("th")).toBe(true)
		expect(isLanguage("TH")).toBe(false)
		expect(isLanguage("xx")).toBe(false)
		expect(isLanguage("")).toBe(false)
		expect(isLanguage(null)).toBe(false)
		expect(isLanguage(undefined)).toBe(false)
	})

	it("gives Thailand to Thai and no country to English", () => {
		expect(COUNTRIES.th).toEqual(["TH"])
		expect(COUNTRIES.en).toEqual([])
	})
})
