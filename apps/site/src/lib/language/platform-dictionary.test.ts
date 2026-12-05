import { describe, expect, it } from "bun:test"
import {
	PLATFORM_LANGUAGES,
	platformAssetPath,
	platformBuildFile,
	platformDictionaryFor,
} from "./platform-dictionary"

/** Every string one key carries, so a list is read like its neighbours. */
function textsOf(value: unknown): readonly string[] {
	return Array.isArray(value) ? value : [String(value)]
}

describe("the Platform page's Dictionary", () => {
	it("has the same keys in every Language, so neither is a lesser page", () => {
		const [first, ...rest] = PLATFORM_LANGUAGES.map((entry) => Object.keys(entry.dictionary).sort())
		for (const keys of rest) expect(keys).toEqual(first ?? [])
	})

	it("writes every string, so no page renders an empty label", () => {
		for (const entry of PLATFORM_LANGUAGES) {
			for (const [key, value] of Object.entries(entry.dictionary)) {
				expect({ language: entry.language, key, texts: textsOf(value).length > 0 }).toEqual({
					language: entry.language,
					key,
					texts: true,
				})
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

	it("keeps one explanation per title in both Languages", () => {
		for (const { language, dictionary } of PLATFORM_LANGUAGES) {
			expect({ language, copies: dictionary.whyCopies.length }).toEqual({
				language,
				copies: dictionary.whyTitles.length,
			})
		}
	})

	it("keeps the title and the description short enough for a search result", () => {
		for (const { language, dictionary } of PLATFORM_LANGUAGES) {
			expect({ language, title: dictionary.documentTitle.length <= 60 }).toEqual({
				language,
				title: true,
			})
			expect({ language, description: dictionary.description.length <= 155 }).toEqual({
				language,
				description: true,
			})
		}
	})

	it("states no markup, because the page would show the tags as text", () => {
		for (const { dictionary } of PLATFORM_LANGUAGES) {
			for (const text of [
				...dictionary.whyCopies,
				...dictionary.platformParts,
				dictionary.heroSubline,
				dictionary.selfHostLede,
			]) {
				expect(text).not.toMatch(/[<>]/)
			}
		}
	})

	it("writes the root language at platform/, and Thai at th/platform/", () => {
		expect(platformBuildFile("en")).toBe("platform/index.html")
		expect(platformBuildFile("th")).toBe("th/platform/index.html")
		expect(platformAssetPath("en")).toBe("/platform/")
		expect(platformAssetPath("th")).toBe("/th/platform/")
		expect(platformDictionaryFor("th").heroHeadingAccent).not.toBe(
			platformDictionaryFor("en").heroHeadingAccent,
		)
	})
})
