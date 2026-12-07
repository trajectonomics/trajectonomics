import { describe, expect, it } from "bun:test"
import { type HtmlElement, type ScannedPage, textOf } from "../lib/build/html"
import { LANGUAGES } from "../lib/language/languages"
import { openJotDictionaryFor } from "../lib/language/openjot-dictionary"
import OpenJotClosing from "./openjot/OpenJotClosing.astro"
import OpenJotHero from "./openjot/OpenJotHero.astro"
import { renderComponent } from "./testing/render"
import { scanComponent, withAttribute, withClass } from "./testing/scan"

function linksWithin(page: ScannedPage, ancestor: HtmlElement): HtmlElement[] {
	return page.elements.filter(
		(element) => element.tag === "a" && element.ancestors.includes(ancestor),
	)
}

function oneWithin(page: ScannedPage, token: string): HtmlElement {
	const [element] = withClass(page, token)
	if (element === undefined) throw new Error(`the page rendered no .${token}`)
	return element
}

function describeLinks(page: ScannedPage, links: readonly HtmlElement[]) {
	return links.map((link) => ({
		href: link.attributes["href"],
		text: textOf(page, link).trim(),
		referrerpolicy: link.attributes["referrerpolicy"],
		primary: (link.attributes["class"] ?? "").split(/\s+/).includes("closing-primary"),
	}))
}

describe("the OpenJot page's primary actions in every Language", () => {
	for (const { language } of LANGUAGES) {
		const dictionary = openJotDictionaryFor(language)

		it(`keeps the tester sign-up inside the hero, with no button above it (${language})`, async () => {
			const page = scanComponent(await renderComponent(OpenJotHero, { dictionary, language }))
			const signup = oneWithin(page, "openjot-signup")
			expect(withAttribute(page, "class", "openjot-actions")).toHaveLength(0)
			expect(withAttribute(page, "href", "#testers")).toHaveLength(0)
			expect(signup.attributes["id"]).toBe("testers")
			expect(signup.ancestors.some((ancestor) => "data-hero" in ancestor.attributes)).toBe(true)
			expect(withAttribute(page, "id", "testers")).toHaveLength(1)
		})

		it(`makes the closing action the tester sign-up, under the #install anchor (${language})`, async () => {
			const page = scanComponent(await renderComponent(OpenJotClosing, { dictionary }))
			const install = page.elements.find((element) => element.attributes["id"] === "install")
			if (install === undefined) throw new Error("the closing section rendered no #install block")
			expect(describeLinks(page, linksWithin(page, install))).toEqual([
				{
					href: "#testers",
					text: dictionary.testerHeroLink,
					referrerpolicy: undefined,
					primary: true,
				},
			])
		})
	}
})
