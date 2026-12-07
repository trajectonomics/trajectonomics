import { describe, expect, it } from "bun:test"
import { ENGLISH_ORG } from "./en-org"
import { ORG_LANGUAGES, orgBuildFile, orgDictionaryFor } from "./org-dictionary"
import { THAI_ORG } from "./th-org"

/** Every string one key carries, so a list is read like its neighbours. */
function textsOf(value: unknown): readonly string[] {
	return Array.isArray(value) ? value : [String(value)]
}

describe("the organisation home's Dictionary", () => {
	it("has the same keys in every Language, so neither is a lesser page", () => {
		const [first, ...rest] = ORG_LANGUAGES.map((entry) => Object.keys(entry.dictionary).sort())
		for (const keys of rest) expect(keys).toEqual(first ?? [])
	})

	it("writes every string, so no page renders an empty label", () => {
		for (const entry of ORG_LANGUAGES) {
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

	it("keeps the four build principles paired in both Languages", () => {
		for (const { language, dictionary } of ORG_LANGUAGES) {
			expect({
				language,
				titles: dictionary.buildTitles.length,
				copies: dictionary.buildCopies.length,
			}).toEqual({ language, titles: 4, copies: 4 })
		}
	})

	it("states the answers the two apps give, in both Languages", () => {
		expect(`${ENGLISH_ORG.heroHeadingPrefix} ${ENGLISH_ORG.heroHeadingAccent}`).toBe(
			"See where your money goes, and when you can stop.",
		)
		expect(`${THAI_ORG.heroHeadingPrefix} ${THAI_ORG.heroHeadingAccent}`).toBe(
			"เห็นว่าเงินไปไหน และหยุดทำงานได้เมื่อไหร่",
		)
	})

	it("keeps four trust facts in both Languages", () => {
		for (const { language, dictionary } of ORG_LANGUAGES) {
			expect({ language, facts: dictionary.heroTrust.length }).toEqual({ language, facts: 4 })
		}
	})

	it("heads each product card with the question its page answers", () => {
		expect(ENGLISH_ORG.productsHeading).toBe("Two apps, one question each")
		expect(ENGLISH_ORG.openRetireQuestion).toBe("Enough to retire?")
		expect(ENGLISH_ORG.openJotQuestion).toBe("Where does my money go?")
	})

	it("gives the share card the same headline in both Languages", () => {
		for (const { dictionary } of ORG_LANGUAGES) {
			expect(dictionary.shareStatement).toBe(
				`${dictionary.heroHeadingPrefix} ${dictionary.heroHeadingAccent}`,
			)
		}
	})

	it("keeps the title and the description short enough for a search result", () => {
		for (const { language, dictionary } of ORG_LANGUAGES) {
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

	it("writes each Language's home at the assets root or beside the root Language", () => {
		expect(orgBuildFile("en")).toBe("index.html")
		expect(orgBuildFile("th")).toBe("th/index.html")
		expect(orgDictionaryFor("th").heroHeadingAccent).not.toBe(
			orgDictionaryFor("en").heroHeadingAccent,
		)
	})
})
