import { describe, expect, it } from "bun:test"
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

	it("keeps the four strip items, the twenty banking apps and the twelve capabilities, in each Language", () => {
		for (const { language, dictionary } of OPENJOT_LANGUAGES) {
			expect({ language, titles: dictionary.featureTitles.length }).toEqual({ language, titles: 4 })
			expect({ language, apps: dictionary.supportedApps.length }).toEqual({ language, apps: 20 })
			expect({ language, capabilities: dictionary.capabilityTitles.length }).toEqual({
				language,
				capabilities: 12,
			})
			expect({ language, capabilityCopies: dictionary.capabilityCopies.length }).toEqual({
				language,
				capabilityCopies: 12,
			})
			expect({ language, steps: dictionary.howStepTitles.length }).toEqual({ language, steps: 3 })
			expect({ language, stepCopies: dictionary.howStepCopies.length }).toEqual({
				language,
				stepCopies: 3,
			})
			expect({ language, rows: dictionary.howRowNames.length }).toEqual({ language, rows: 3 })
			expect({ language, bars: dictionary.howBarLabels.length }).toEqual({ language, bars: 3 })
			expect({ language, stats: dictionary.howStatValues.length }).toEqual({ language, stats: 4 })
			expect({ language, statLabels: dictionary.howStatLabels.length }).toEqual({
				language,
				statLabels: 4,
			})
		}
	})

	it("pins the four strip titles in each Language, in the order the icons take them", () => {
		expect(openJotDictionaryFor("en").featureTitles).toEqual([
			"Reads slips from 20 apps",
			"Sorts itself",
			"Stays on your phone",
			"Free, no ads",
		])
		expect(openJotDictionaryFor("th").featureTitles).toEqual([
			"อ่านสลิปจาก 20 แอป",
			"แยกหมวดให้เอง",
			"อยู่ในมือถือคุณ",
			"ฟรี ไม่มีโฆษณา",
		])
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

	it("writes the root Language at openjot/, and Thai at th/openjot/", () => {
		expect(openJotBuildFile("en")).toBe("openjot/index.html")
		expect(openJotBuildFile("th")).toBe("th/openjot/index.html")
		expect(openJotDictionaryFor("th").heroHeadingAccent).not.toBe(
			openJotDictionaryFor("en").heroHeadingAccent,
		)
	})
})
