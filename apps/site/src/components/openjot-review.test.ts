import { describe, expect, it } from "bun:test"
import { elementsByTag, type HtmlElement, type ScannedPage, textOf } from "../lib/build/html"
import { unescapeText } from "../lib/build/html-tag"
import type { Language } from "../lib/language/language"
import { LANGUAGES } from "../lib/language/languages"
import { openJotDictionaryFor } from "../lib/language/openjot-dictionary"
import { OPENJOT_REVIEW_URL } from "../lib/site/openjot"
import OpenJotReview from "./openjot/OpenJotReview.astro"
import { renderComponent } from "./testing/render"
import { headings, scanComponent, withClass } from "./testing/scan"

function text(page: ScannedPage, element: HtmlElement): string {
	return unescapeText(textOf(page, element))
}

/** The review section, as a scanned page, in each Language the Site builds. */
async function rendered(language: Language) {
	const dictionary = openJotDictionaryFor(language)
	const page = scanComponent(await renderComponent(OpenJotReview, { dictionary, language }))
	return { page, dictionary }
}

describe("the OpenJot review section", () => {
	for (const { language } of LANGUAGES) {
		it(`carries one h2 and no deeper heading (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			expect(headings(page).map((element) => element.tag)).toEqual(["h2"])
			expect(text(page, headings(page)[0] as HtmlElement)).toBe(dictionary.reviewHeading)
		})

		it(`quotes the post and names its author (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			const quote = withClass(page, "openjot-review-quote")[0] as HtmlElement
			expect(text(page, quote)).toContain(dictionary.reviewQuote)
			const meta = withClass(page, "openjot-review-meta")[0] as HtmlElement
			expect(text(page, meta)).toContain(dictionary.reviewAuthor)
		})

		it(`links the quote to the post it came from (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			const links = elementsByTag(page, "a").filter(
				(element) => element.attributes["href"] === OPENJOT_REVIEW_URL,
			)
			expect(links).toHaveLength(1)
			expect(text(page, links[0] as HtmlElement)).toBe(dictionary.reviewLinkLabel)
		})
	}
})
