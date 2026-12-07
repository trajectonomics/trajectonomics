import { describe, expect, it } from "bun:test"
import { elementsByTag, textOf } from "../lib/build/html"
import { LANGUAGES } from "../lib/language/languages"
import { orgDictionaryFor } from "../lib/language/org-dictionary"
import { DEMO_PATH, OPENJOT_PATH, OPENRETIRE_PATH } from "../lib/site"
import OrgHome from "./org/OrgHome.astro"
import { renderComponent } from "./testing/render"
import { headings, scanComponent, withAttribute, withClass } from "./testing/scan"

describe("the organisation home in every Language", () => {
	for (const { language } of LANGUAGES) {
		const dictionary = orgDictionaryFor(language)

		it(`makes the goal its one claim, with one h2 for each section (${language})`, async () => {
			const page = scanComponent(await renderComponent(OrgHome, { language }))
			expect(headings(page).map((element) => element.tag)).toEqual(["h1", "h2", "h2", "h2"])
			expect(textOf(page, elementsByTag(page, "h1")[0] as never)).toBe(
				`${dictionary.heroHeadingPrefix} ${dictionary.heroHeadingAccent}`,
			)
		})

		it(`shows every section's own heading (${language})`, async () => {
			const page = scanComponent(await renderComponent(OrgHome, { language }))
			const h2s = elementsByTag(page, "h2").map((element) => textOf(page, element))
			expect(h2s).toEqual([
				dictionary.productsHeading,
				dictionary.buildHeading,
				dictionary.openHeading,
			])
		})

		it(`renders the hero, the products, the principles and the public links (${language})`, async () => {
			const page = scanComponent(await renderComponent(OrgHome, { language }))
			expect(withAttribute(page, "data-hero")).toHaveLength(1)
			expect(withAttribute(page, "data-org-products")).toHaveLength(1)
			expect(withAttribute(page, "data-org-build")).toHaveLength(1)
			expect(withAttribute(page, "data-org-open")).toHaveLength(1)
			expect(withClass(page, "org-product")).toHaveLength(2)
			expect(withClass(page, "org-build-item")).toHaveLength(4)
		})

		it(`leads each product card to its own page, and OpenRetire to the live demo (${language})`, async () => {
			const page = scanComponent(await renderComponent(OrgHome, { language }))
			const hrefs = elementsByTag(page, "a").map((element) => element.attributes["href"])
			expect(hrefs).toContain(OPENRETIRE_PATH)
			expect(hrefs).toContain(DEMO_PATH)
			expect(hrefs).toContain(OPENJOT_PATH)
			const cards = withClass(page, "org-product").map((card) => textOf(page, card))
			expect(cards[0]).toContain(dictionary.openRetireQuestion)
			expect(cards[1]).toContain(dictionary.openJotQuestion)
		})

		it(`puts both live apps in the hero: the Dashboard window with its poster, and the OpenJot phone (${language})`, async () => {
			const page = scanComponent(await renderComponent(OrgHome, { language }))
			expect(withAttribute(page, "data-hero-ground")).toHaveLength(0)
			expect(withAttribute(page, "data-live")).toHaveLength(1)
			expect(withAttribute(page, "data-phone")).toHaveLength(1)
			const [poster, ...others] = withClass(page, "live-poster")
			expect(others).toHaveLength(0)
			expect(poster?.tag).toBe("img")
			expect(poster?.attributes["src"]).toBe("/features/fi.webp")
			expect(poster?.attributes["alt"]).toBe("")
		})

		it(`shows each product's own screenshot in its card with its alt text (${language})`, async () => {
			const page = scanComponent(await renderComponent(OrgHome, { language }))
			const shots = elementsByTag(page, "img").filter((image) =>
				image.ancestors.some((ancestor) =>
					(ancestor.attributes["class"] ?? "").split(" ").includes("org-product-shot"),
				),
			)
			expect(shots.map((image) => image.attributes["src"])).toEqual([
				"/features/fi.webp",
				"/openjot/home.webp",
			])
			expect(shots.map((image) => image.attributes["alt"])).toEqual([
				dictionary.openRetireImageAlt,
				dictionary.openJotImageAlt,
			])
		})
	}
})
