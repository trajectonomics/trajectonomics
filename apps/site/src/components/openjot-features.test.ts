import { describe, expect, it } from "bun:test"
import { type HtmlElement, type ScannedPage, textOf } from "../lib/build/html"
import { unescapeText } from "../lib/build/html-tag"
import type { Language } from "../lib/language/language"
import { LANGUAGES } from "../lib/language/languages"
import { openJotDictionaryFor } from "../lib/language/openjot-dictionary"
import OpenJotFeatures from "./openjot/OpenJotFeatures.astro"
import { renderComponent } from "./testing/render"
import { headings, scanComponent, withClass } from "./testing/scan"

function text(page: ScannedPage, element: HtmlElement): string {
	return unescapeText(textOf(page, element))
}

/** The feature list section, as a scanned page, in each Language the Site builds. */
async function rendered(language: Language) {
	const dictionary = openJotDictionaryFor(language)
	const page = scanComponent(await renderComponent(OpenJotFeatures, { dictionary, language }))
	return { page, dictionary }
}

describe("the OpenJot feature list section", () => {
	for (const { language } of LANGUAGES) {
		it(`carries one h2 and no deeper heading, so a capability title is plain text (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			expect(headings(page).map((element) => element.tag)).toEqual(["h2"])
			expect(text(page, headings(page)[0] as HtmlElement)).toBe(dictionary.capabilitiesHeading)
		})

		it(`shows every capability's title and sentence in order (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			const titles = withClass(page, "feature-title").map((element) => text(page, element))
			const copies = withClass(page, "feature-copy").map((element) => text(page, element))
			expect(titles).toEqual([...dictionary.capabilityTitles])
			expect(copies).toEqual([...dictionary.capabilityCopies])
		})

		it(`paints each cell on the page surface so its text has a published background (${language})`, async () => {
			const { page } = await rendered(language)
			for (const cell of withClass(page, "feature")) {
				expect(cell.attributes["class"]).toContain("bg-background")
			}
		})
	}
})
