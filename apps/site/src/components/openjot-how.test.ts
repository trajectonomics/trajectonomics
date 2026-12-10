import { describe, expect, it } from "bun:test"
import { elementsByTag, type HtmlElement, type ScannedPage, textOf } from "../lib/build/html"
import { unescapeText } from "../lib/build/html-tag"
import type { Language } from "../lib/language/language"
import { LANGUAGES } from "../lib/language/languages"
import { openJotDictionaryFor } from "../lib/language/openjot-dictionary"
import { openJotHowShots } from "../lib/site/openjot-shots"
import OpenJotHow from "./openjot/OpenJotHow.astro"
import { renderComponent } from "./testing/render"
import { headings, scanComponent, withClass } from "./testing/scan"

function text(page: ScannedPage, element: HtmlElement): string {
	return unescapeText(textOf(page, element))
}

/** The walkthrough section, as a scanned page, in each Language the Site builds. */
async function rendered(language: Language) {
	const dictionary = openJotDictionaryFor(language)
	const page = scanComponent(await renderComponent(OpenJotHow, { dictionary, language }))
	return { page, dictionary }
}

describe("the OpenJot walkthrough section", () => {
	for (const { language } of LANGUAGES) {
		it(`carries one h2 and no deeper heading, so a step title is plain text (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			expect(headings(page).map((element) => element.tag)).toEqual(["h2"])
			expect(text(page, headings(page)[0] as HtmlElement)).toBe(dictionary.howHeading)
		})

		it(`shows every step's title and sentence in order (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			const names = withClass(page, "how-step-name").map((element) => text(page, element))
			const copies = withClass(page, "openjot-how-step-copy").map((element) => text(page, element))
			expect(names).toEqual([...dictionary.howStepTitles])
			expect(copies).toEqual([...dictionary.howStepCopies])
		})

		it(`shows the app's own screens with their text equivalents, in step order (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			const shots = openJotHowShots(language)
			const images = elementsByTag(page, "img")
			expect(images.map((image) => image.attributes["src"])).toEqual(shots.map((shot) => shot.src))
			expect(images.map((image) => unescapeText(image.attributes["alt"] ?? ""))).toEqual([
				dictionary.howSlipAlt,
				dictionary.howRowsAlt,
				dictionary.howSummaryAlt,
			])
			expect(
				images.map((image) => [image.attributes["width"], image.attributes["height"]]),
			).toEqual(shots.map((shot) => [String(shot.width), String(shot.height)]))
		})

		it(`says the screenshots use sample data, and shows the four figures in order (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			const note = withClass(page, "openjot-how-note")[0] as HtmlElement
			expect(text(page, note)).toBe(dictionary.howSampleNote)
			const values = withClass(page, "how-stat-value").map((element) => text(page, element))
			const labels = withClass(page, "how-stat-label").map((element) => text(page, element))
			expect(values).toEqual([...dictionary.howStatValues])
			expect(labels).toEqual([...dictionary.howStatLabels])
		})
	}
})
