import { describe, expect, it } from "bun:test"
import type { Dictionary } from "./dictionary"
import { currentLanguageName, OWNER_WRITTEN_PLACEHOLDER } from "./dictionary"
import { dictionaryFor, LANGUAGES } from "./languages"

/** The keys of one Dictionary, as the owner-written rule reads them. */
function keysOf(dictionary: Dictionary): (keyof Dictionary)[] {
	return Object.keys(dictionary) as (keyof Dictionary)[]
}

/** Every string one key carries, so a key that is a list of strings is read like its neighbours. */
function textsOf(value: Dictionary[keyof Dictionary]): readonly string[] {
	return typeof value === "string" ? [value] : value
}

describe("the Dictionary of every Language", () => {
	it("has the same keys in every Language, so neither is a lesser page", () => {
		const first = LANGUAGES[0]
		if (first === undefined) throw new Error("the Site speaks no Language")
		const keys = keysOf(first.dictionary).sort()
		for (const entry of LANGUAGES) {
			expect(keysOf(entry.dictionary).sort()).toEqual(keys)
		}
	})

	it("leaves the keys only the owner may write as the placeholder, and no other", () => {
		for (const entry of LANGUAGES) {
			for (const key of keysOf(entry.dictionary)) {
				const owner = entry.ownerWritten.includes(key)
				const placeholder = textsOf(entry.dictionary[key]).some((text) =>
					text.includes(OWNER_WRITTEN_PLACEHOLDER),
				)
				expect({ key, placeholder }).toEqual({ key, placeholder: owner })
			}
		}
	})

	it("writes every string, so no page renders an empty label", () => {
		for (const entry of LANGUAGES) {
			for (const key of keysOf(entry.dictionary)) {
				const texts = textsOf(entry.dictionary[key])
				expect({ key, written: texts.every((text) => text.trim().length > 0) }).toEqual({
					key,
					written: true,
				})
				expect({ key, texts: texts.length > 0 }).toEqual({ key, texts: true })
			}
		}
	})

	it("sets the English hero headline the owner asked for, with its accent", () => {
		const english = dictionaryFor("en")
		expect(english.heroHeadingPrefix).toBe("Plan your retirement")
		expect(english.heroHeadingAccent).toBe("free, on your desktop.")
	})

	it("sets the Thai hero headline, with its accent", () => {
		const thai = dictionaryFor("th")
		expect(thai.heroHeadingPrefix).toBe("วางแผนเกษียณ")
		expect(thai.heroHeadingAccent).toBe("ฟรี บนคอมพิวเตอร์")
	})

	it("keeps the repository link label the owner approved", () => {
		expect(dictionaryFor("en").repoLinkLabel).toBe("GitHub stars")
	})

	it("writes the five features in every Language", () => {
		for (const { language, dictionary } of LANGUAGES) {
			expect({ language, titles: dictionary.featureTitles.length }).toEqual({ language, titles: 5 })
			expect({ language, copies: dictionary.featureCopies.length }).toEqual({ language, copies: 5 })
		}
	})

	it("retires every CLI and agent string, because the page no longer tells that story", () => {
		const retired = [
			"actionHeading",
			"actionLede",
			"actionQuestion",
			"actionYou",
			"actionAgent",
			"actionWithoutLabel",
			"actionWithLabel",
			"actionGuesses",
			"actionReask",
			"actionExplain",
			"actionGuessReason",
			"actionSure",
			"actionConfession",
			"actionAnswer",
			"actionGuideQuestion",
			"actionAttach",
			"actionAttachName",
			"actionNeedMore",
			"actionData",
			"actionSkillLine",
			"actionProvenance",
			"agentsEyebrow",
			"agentsHeading",
			"agentsLede",
			"heroVersion",
			"heroLicence",
			"heroSecondaryLink",
			"cliInstallLink",
			"copy",
			"copied",
			"copiedLabel",
			"copyFailed",
			"ctaInstallLink",
			"footerCliDocsLink",
			"footerInstallLink",
			"footerCliRepo",
			"footerSkillsRepo",
			"footerReleases",
			"releaseLine",
			"releaseDate",
		] as const
		for (const { language, dictionary } of LANGUAGES) {
			for (const key of retired) {
				expect({ language, key, present: key in dictionary }).toEqual({
					language,
					key,
					present: false,
				})
			}
		}
	})

	it("retires the three step labels, because the window has no steps any more", () => {
		for (const { language, dictionary } of LANGUAGES) {
			expect({ language, steps: "stepLabels" in dictionary }).toEqual({ language, steps: false })
		}
	})

	it("keeps the document title and the description the owner approved, in every Language", () => {
		expect(dictionaryFor("en").documentTitle).toBe(
			"OpenRetire — free retirement planner for your desktop",
		)
		expect(dictionaryFor("en").description).toBe(
			"OpenRetire is a free retirement planner for your desktop. See when you can stop working. Your data stays on your computer, with no sign-up.",
		)
		expect(dictionaryFor("th").documentTitle).toBe("OpenRetire — แอปวางแผนเกษียณฟรี บนคอมพิวเตอร์")
		expect(dictionaryFor("th").description).toBe(
			"OpenRetire แอปวางแผนเกษียณฟรีบนคอมพิวเตอร์ ใส่เงินเก็บกับรายจ่าย แล้วรู้ว่าหยุดทำงานได้เมื่อไหร่ ข้อมูลอยู่ในเครื่องคุณ ไม่ต้องสมัคร",
		)
	})

	it("keeps the title and the description short enough for a search result", () => {
		for (const entry of LANGUAGES) {
			const { documentTitle, description } = entry.dictionary
			expect({ language: entry.language, title: documentTitle.length <= 60 }).toEqual({
				language: entry.language,
				title: true,
			})
			expect({ language: entry.language, description: description.length <= 155 }).toEqual({
				language: entry.language,
				description: true,
			})
		}
	})

	it("names OpenRetire first in the document title and the description of every Language", () => {
		for (const entry of LANGUAGES) {
			const { documentTitle, description } = entry.dictionary
			expect({
				language: entry.language,
				title: documentTitle.startsWith("OpenRetire — "),
			}).toEqual({ language: entry.language, title: true })
			expect({
				language: entry.language,
				description: description.startsWith("OpenRetire "),
			}).toEqual({ language: entry.language, description: true })
		}
	})

	it("names each Language in its own words, and the short label of the reading one", () => {
		expect(dictionaryFor("en").languageName).toBe("English")
		expect(dictionaryFor("th").languageName).toBe("ไทย")
		expect(dictionaryFor("en").languageSwitchLabel).toBe("EN")
		expect(dictionaryFor("th").languageSwitchLabel).toBe("ไทย")
	})
})

describe("the hero headline", () => {
	it("holds still: a plain run and one accent, with nothing for a script to cycle", () => {
		for (const entry of LANGUAGES) {
			const keys = Object.keys(entry.dictionary)
			expect({ language: entry.language, cycles: keys.includes("heroHeadingCycle") }).toEqual({
				language: entry.language,
				cycles: false,
			})
			expect(entry.dictionary.heroHeadingAccent).not.toBe(entry.dictionary.heroHeadingPrefix)
		}
	})
})

describe("the accessible name of the current Language link", () => {
	it("is the Language's own name when the visible label already is it", () => {
		expect(currentLanguageName(dictionaryFor("th"))).toBe("ไทย")
	})

	it("keeps the visible short label in front of the full name", () => {
		expect(currentLanguageName(dictionaryFor("en"))).toBe("EN — English")
	})
})
