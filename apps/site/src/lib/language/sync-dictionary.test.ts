import { describe, expect, it } from "bun:test"
import { SYNC_LANGUAGES, syncAssetPath, syncBuildFile, syncDictionaryFor } from "./sync-dictionary"

/** Every string one key carries, so a list is read like its neighbours. */
function textsOf(value: unknown): readonly string[] {
	return Array.isArray(value) ? value : [String(value)]
}

describe("the Sync page's Dictionary", () => {
	it("has the same keys in every Language, so neither is a lesser page", () => {
		const [first, ...rest] = SYNC_LANGUAGES.map((entry) => Object.keys(entry.dictionary).sort())
		for (const keys of rest) expect(keys).toEqual(first ?? [])
	})

	it("writes every string, so no page renders an empty label", () => {
		for (const entry of SYNC_LANGUAGES) {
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

	it("keeps the four features paired in both Languages", () => {
		for (const { language, dictionary } of SYNC_LANGUAGES) {
			expect({
				language,
				titles: dictionary.featureTitles.length,
				copies: dictionary.featureCopies.length,
			}).toEqual({ language, titles: 4, copies: 4 })
		}
	})

	it("keeps the Family plan's four includes in both Languages", () => {
		for (const { language, dictionary } of SYNC_LANGUAGES) {
			expect({ language, includes: dictionary.familyIncludes.length }).toEqual({
				language,
				includes: 4,
			})
		}
	})

	it("keeps one answer per question in both Languages", () => {
		for (const { language, dictionary } of SYNC_LANGUAGES) {
			expect({ language, answers: dictionary.faqAnswers.length }).toEqual({
				language,
				answers: dictionary.faqQuestions.length,
			})
		}
	})

	it("keeps the title and the description short enough for a search result", () => {
		for (const { language, dictionary } of SYNC_LANGUAGES) {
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

	it("states no markup in the FAQ answers, because the page would show the tags as text", () => {
		for (const { dictionary } of SYNC_LANGUAGES) {
			for (const answer of dictionary.faqAnswers) expect(answer).not.toMatch(/[<>]/)
		}
	})

	it("writes the root language at sync/, and Thai at th/sync/", () => {
		expect(syncBuildFile("en")).toBe("sync/index.html")
		expect(syncBuildFile("th")).toBe("th/sync/index.html")
		expect(syncAssetPath("en")).toBe("/sync/")
		expect(syncAssetPath("th")).toBe("/th/sync/")
		expect(syncDictionaryFor("th").heroHeadingAccent).not.toBe(
			syncDictionaryFor("en").heroHeadingAccent,
		)
	})
})
