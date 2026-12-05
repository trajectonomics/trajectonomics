import { describe, expect, it } from "bun:test"
import {
	OPENJOT_ALTERNATIVE_URL,
	OPENJOT_SIGNING_FINGERPRINT,
	openJotComparisonPostUrl,
} from "../site/openjot"
import { OPENJOT_LANGUAGES, openJotBuildFile, openJotDictionaryFor } from "./openjot-dictionary"

/** Every string one key carries, so a list is read like its neighbours. */
function textsOf(value: unknown): readonly string[] {
	return Array.isArray(value) ? value : [String(value)]
}

describe("the OpenJot page's Dictionary", () => {
	it("has the same keys in every Language, so neither is a lesser page", () => {
		const [first, ...rest] = OPENJOT_LANGUAGES.map((entry) => Object.keys(entry.dictionary).sort())
		for (const keys of rest) expect(keys).toEqual(first ?? [])
	})

	it("writes every string, so no page renders an empty label", () => {
		for (const entry of OPENJOT_LANGUAGES) {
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

	it("keeps the six features, the three steps, the four screenshots and the four privacy claims paired", () => {
		for (const { language, dictionary } of OPENJOT_LANGUAGES) {
			expect({ language, apps: dictionary.supportedApps.length }).toEqual({
				language,
				apps: 6,
			})
			expect({ language, titles: dictionary.featureTitles.length }).toEqual({ language, titles: 6 })
			expect({ language, copies: dictionary.featureCopies.length }).toEqual({ language, copies: 6 })
			expect({ language, steps: dictionary.stepTitles.length }).toEqual({ language, steps: 3 })
			expect({ language, stepCopies: dictionary.stepCopies.length }).toEqual({
				language,
				stepCopies: 3,
			})
			expect({ language, testerSteps: dictionary.testerStepTitles.length }).toEqual({
				language,
				testerSteps: 3,
			})
			expect({ language, testerStepCopies: dictionary.testerStepCopies.length }).toEqual({
				language,
				testerStepCopies: 3,
			})
			expect({ language, captions: dictionary.screenCaptions.length }).toEqual({
				language,
				captions: 4,
			})
			expect({ language, alts: dictionary.screenAlts.length }).toEqual({ language, alts: 4 })
			expect({ language, claims: dictionary.privacyTitles.length }).toEqual({
				language,
				claims: 4,
			})
			expect({ language, claimCopies: dictionary.privacyCopies.length }).toEqual({
				language,
				claimCopies: 4,
			})
			expect({ language, questions: dictionary.faqQuestions.length }).toEqual({
				language,
				questions: 6,
			})
			expect({ language, answers: dictionary.faqAnswers.length }).toEqual({
				language,
				answers: 6,
			})
		}
	})

	it("keeps the English captions and tester steps to twelve words and the install steps to ten", () => {
		const english = openJotDictionaryFor("en")
		const words = (text: string): number => text.split(/\s+/).filter(Boolean).length
		for (const caption of english.screenCaptions) {
			expect({ caption, short: words(caption) <= 12 }).toEqual({ caption, short: true })
		}
		for (const copy of english.stepCopies) {
			expect({ copy, short: words(copy) <= 10 }).toEqual({ copy, short: true })
		}
		// Step 2 names both taps, so the tester steps get the captions' twelve words, not the install
		// steps' ten. The line still has to stay a sentence, not become a paragraph.
		for (const copy of english.testerStepCopies) {
			expect({ copy, short: words(copy) <= 12 }).toEqual({ copy, short: true })
		}
	})

	it("keeps the title and the description short enough for a search result", () => {
		for (const { language, dictionary } of OPENJOT_LANGUAGES) {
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

	it("states no markup in any FAQ text, because the page would show the tags as text", () => {
		for (const { dictionary } of OPENJOT_LANGUAGES) {
			for (const text of [...dictionary.faqQuestions, ...dictionary.faqAnswers]) {
				expect(text).not.toMatch(/[<>]/)
			}
		}
	})

	it("keeps the signing certificate's fingerprint verbatim in every Language", () => {
		for (const { dictionary } of OPENJOT_LANGUAGES) {
			expect(dictionary.faqAnswers[1]).toContain(OPENJOT_SIGNING_FINGERPRINT)
		}
	})

	it("writes the root Language at openjot/, and Thai at th/openjot/", () => {
		expect(openJotBuildFile("en")).toBe("openjot/index.html")
		expect(openJotBuildFile("th")).toBe("th/openjot/index.html")
		expect(openJotDictionaryFor("th").heroHeadingAccent).not.toBe(
			openJotDictionaryFor("en").heroHeadingAccent,
		)
	})

	it("links the MeowJot alternative and the comparison post under the FAQ", () => {
		expect(OPENJOT_ALTERNATIVE_URL).toBe("https://trajectonomics.com/openjot/meowjot-alternative/")
		expect(openJotComparisonPostUrl("en")).toBe(
			"https://trajectonomics.com/blog/compare/openjot-vs-meowjot/",
		)
		expect(openJotComparisonPostUrl("th")).toBe(
			"https://trajectonomics.com/blog/th/compare/openjot-vs-meowjot/",
		)
		expect(openJotDictionaryFor("en").faqAlternativeLink).toBe(
			"Using MeowJot? See OpenJot as a MeowJot alternative",
		)
		expect(openJotDictionaryFor("en").faqComparisonLink).toBe(
			"Read the OpenJot vs MeowJot comparison",
		)
		expect(openJotDictionaryFor("th").faqAlternativeLink).toBe(
			"ใช้เหมียวจดอยู่? ดู OpenJot ทางเลือกแทนเหมียวจด",
		)
		expect(openJotDictionaryFor("th").faqComparisonLink).toBe("อ่านบทความเทียบ OpenJot vs เหมียวจด")
	})
})
