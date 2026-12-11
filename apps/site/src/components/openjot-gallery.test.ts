import { describe, expect, it } from "bun:test"
import { elementsByTag, type HtmlElement, type ScannedPage, textOf } from "../lib/build/html"
import { unescapeText } from "../lib/build/html-tag"
import type { Language } from "../lib/language/language"
import { LANGUAGES } from "../lib/language/languages"
import { openJotDictionaryFor } from "../lib/language/openjot-dictionary"
import { openJotGalleryShots } from "../lib/site/openjot-shots"
import OpenJotGallery from "./openjot/OpenJotGallery.astro"
import { renderComponent } from "./testing/render"
import { headings, scanComponent, withClass } from "./testing/scan"

function text(page: ScannedPage, element: HtmlElement): string {
	return unescapeText(textOf(page, element))
}

/** The screen gallery section, as a scanned page, in each Language the Site builds. */
async function rendered(language: Language) {
	const dictionary = openJotDictionaryFor(language)
	const page = scanComponent(await renderComponent(OpenJotGallery, { dictionary, language }))
	return { page, dictionary }
}

describe("the OpenJot screen gallery section", () => {
	for (const { language } of LANGUAGES) {
		it(`carries one h2 and no deeper heading, so a screen title is plain text (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			expect(headings(page).map((element) => element.tag)).toEqual(["h2"])
			expect(text(page, headings(page)[0] as HtmlElement)).toBe(dictionary.galleryHeading)
		})

		it(`shows every screen's title and sentence in order (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			const titles = withClass(page, "openjot-gallery-title").map((element) => text(page, element))
			const copies = withClass(page, "openjot-gallery-copy").map((element) => text(page, element))
			expect(titles).toEqual([...dictionary.galleryTitles])
			expect(copies).toEqual([...dictionary.galleryCopies])
		})

		it(`shows six whole screens with their text equivalents, in strip order (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			const shots = openJotGalleryShots(language)
			const images = elementsByTag(page, "img")
			expect(images.map((image) => image.attributes["src"])).toEqual(shots.map((shot) => shot.src))
			expect(images.map((image) => unescapeText(image.attributes["alt"] ?? ""))).toEqual([
				...dictionary.galleryShotAlts,
			])
			expect(
				images.map((image) => [image.attributes["width"], image.attributes["height"]]),
			).toEqual(shots.map((shot) => [String(shot.width), String(shot.height)]))
		})

		it(`says the screenshots use sample data (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			const note = withClass(page, "openjot-gallery-note")[0] as HtmlElement
			expect(text(page, note)).toBe(dictionary.howSampleNote)
		})
	}
})
