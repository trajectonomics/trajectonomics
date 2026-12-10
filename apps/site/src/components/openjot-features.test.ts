import { describe, expect, it } from "bun:test"
import { elementsByTag, type HtmlElement, type ScannedPage, textOf } from "../lib/build/html"
import { unescapeText } from "../lib/build/html-tag"
import type { Language } from "../lib/language/language"
import { LANGUAGES } from "../lib/language/languages"
import { openJotDictionaryFor } from "../lib/language/openjot-dictionary"
import { openJotCapabilityShot } from "../lib/site/openjot-shots"
import OpenJotFeatures from "./openjot/OpenJotFeatures.astro"
import { renderComponent } from "./testing/render"
import { headings, scanComponent, withAttribute, withClass } from "./testing/scan"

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

		it(`puts the budget screenshot on the fourth card only, runs wide at both ends, and carries no card mascot (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			const cells = withClass(page, "feature")
			const wide = cells.map((cell) =>
				(cell.attributes["class"] ?? "").split(" ").includes("feature-wide"),
			)
			expect(wide).toEqual([
				true,
				false,
				false,
				true,
				false,
				false,
				false,
				false,
				false,
				false,
				false,
				false,
			])
			const last = cells.map((cell) =>
				(cell.attributes["class"] ?? "").split(" ").includes("feature-wide-last"),
			)
			expect(last.filter(Boolean)).toHaveLength(1)
			expect(last[11]).toBe(true)
			expect(cells.some((cell) => cell.attributes["data-mascot-place"] !== undefined)).toBe(false)
			const figures = withAttribute(page, "data-capability-shot")
			expect(figures.map((figure) => figure.attributes["data-capability-shot"])).toEqual(["budget"])
			const images = elementsByTag(page, "img").filter((image) =>
				(image.attributes["src"] ?? "").startsWith("/openjot/"),
			)
			expect(images.map((image) => image.attributes["src"])).toEqual([
				`/openjot/budget-${language}.webp`,
			])
			expect(images.map((image) => unescapeText(image.attributes["alt"] ?? ""))).toEqual([
				...dictionary.capabilityShotAlts,
			])
			const shot = openJotCapabilityShot(3, language)
			expect(shot).toBeDefined()
			expect(
				images.map((image) => [image.attributes["width"], image.attributes["height"]]),
			).toEqual([[String(shot?.width), String(shot?.height)]])
			expect(withClass(page, "feature-shot-note").map((note) => text(page, note))).toEqual([
				dictionary.capabilityShotNote,
			])
		})

		it(`paints each cell on the page surface so its text has a published background (${language})`, async () => {
			const { page } = await rendered(language)
			for (const cell of withClass(page, "feature")) {
				expect(cell.attributes["class"]).toContain("bg-background")
			}
		})
	}
})
