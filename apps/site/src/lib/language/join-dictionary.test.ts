import { describe, expect, it } from "bun:test"
import { JOIN_LANGUAGES, joinAssetPath, joinBuildFile, joinDictionaryFor } from "./join-dictionary"

/** Every string one key carries, so a list is read like its neighbours. */
function textsOf(value: unknown): readonly string[] {
	return Array.isArray(value) ? value : [String(value)]
}

describe("the Join page's Dictionary", () => {
	it("has the same keys in every Language, so neither is a lesser page", () => {
		const [first, ...rest] = JOIN_LANGUAGES.map((entry) => Object.keys(entry.dictionary).sort())
		for (const keys of rest) expect(keys).toEqual(first ?? [])
	})

	it("writes every string, so no page renders an empty label", () => {
		for (const entry of JOIN_LANGUAGES) {
			for (const [key, value] of Object.entries(entry.dictionary)) {
				for (const text of textsOf(value)) {
					expect({ language: entry.language, key, written: text.trim().length > 0 }).toEqual({
						language: entry.language,
						key,
						written: true,
					})
				}
			}
		}
	})

	it("names the one command in every Language, with the name left to replace", () => {
		for (const entry of JOIN_LANGUAGES) {
			expect(entry.dictionary.cliCommand).toBe("openretire sync join-space --my-name YourName")
		}
	})

	it("writes the root language at join/, and Thai at th/join/", () => {
		expect(joinBuildFile("en")).toBe("join/index.html")
		expect(joinBuildFile("th")).toBe("th/join/index.html")
		expect(joinAssetPath("en")).toBe("/join/")
		expect(joinAssetPath("th")).toBe("/th/join/")
		expect(joinDictionaryFor("th").heading).not.toBe(joinDictionaryFor("en").heading)
	})
})
