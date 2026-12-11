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
			expect({ language, shotAlts: dictionary.capabilityShotAlts.length }).toEqual({
				language,
				shotAlts: 3,
			})
			expect({ language, gallery: dictionary.galleryTitles.length }).toEqual({
				language,
				gallery: 6,
			})
			expect({ language, galleryCopies: dictionary.galleryCopies.length }).toEqual({
				language,
				galleryCopies: 6,
			})
			expect({ language, galleryShotAlts: dictionary.galleryShotAlts.length }).toEqual({
				language,
				galleryShotAlts: 6,
			})
		}
	})

	it("pins the four strip titles in each Language, in the order the icons take them", () => {
		expect(openJotDictionaryFor("en").featureTitles).toEqual([
			"Slips become records",
			"Sorts itself",
			"On your phone by default",
			"Free, no ads",
		])
		expect(openJotDictionaryFor("th").featureTitles).toEqual([
			"สลิปกลายเป็นรายการ",
			"แยกหมวดให้เอง",
			"อยู่ในมือถือเป็นค่าเริ่มต้น",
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

	it("pins the salient words of each screenshot's alt text in English, so a recrop cannot drift from its words silently", () => {
		const en = openJotDictionaryFor("en")
		expect(en.howSlipAlt).toContain("Bank Slips & Auto-Scan")
		expect(en.howSummaryAlt).toContain("treemap")
		expect(en.howSummaryAlt).not.toContain("Month")
		expect(en.howSlipAlt).toContain("Calendar Settings")
		expect(en.howSummaryAlt).toContain("By Category")
		expect(en.howSummaryAlt).toContain("By Tag")
		expect(en.capabilityShotAlts[0] ?? "").toContain("20 Thai banks")
		expect(en.capabilityShotAlts[1] ?? "").toContain("average-per-day")
		expect(en.capabilityShotAlts[1] ?? "").toContain("gauge")
		expect(en.capabilityShotAlts[2] ?? "").toContain("App lock")
		expect(en.galleryShotAlts[0] ?? "").toContain("Finnomena")
		expect(en.galleryShotAlts[3] ?? "").toContain("December")
	})

	it("pins the salient words of each screenshot's alt text in Thai, so a recrop cannot drift from its words silently", () => {
		const th = openJotDictionaryFor("th")
		expect(th.howSlipAlt).toContain("สแกนสลิปและธนาคาร")
		expect(th.howSummaryAlt).toContain("แผนภาพ")
		expect(th.howSummaryAlt).not.toContain("เดือนนี้")
		expect(th.howSlipAlt).toContain("ตั้งค่าปฏิทิน")
		expect(th.howSummaryAlt).toContain("ตามหมวดหมู่")
		expect(th.howSummaryAlt).toContain("ตามป้ายกำกับ")
		expect(th.capabilityShotAlts[0] ?? "").toContain("20 แห่ง (3/20)")
		expect(th.capabilityShotAlts[1] ?? "").toContain("ส่วนโค้ง")
		expect(th.capabilityShotAlts[1] ?? "").toContain("เหลือใช้")
		expect(th.capabilityShotAlts[2] ?? "").toContain("ล็อกแอป")
		expect(th.galleryShotAlts[0] ?? "").toContain("Finnomena")
	})

	it("writes the root Language at openjot/, and Thai at th/openjot/", () => {
		expect(openJotBuildFile("en")).toBe("openjot/index.html")
		expect(openJotBuildFile("th")).toBe("th/openjot/index.html")
		expect(openJotDictionaryFor("th").heroHeadingAccent).not.toBe(
			openJotDictionaryFor("en").heroHeadingAccent,
		)
	})
})
