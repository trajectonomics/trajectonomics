import { describe, expect, it } from "bun:test"
import { type HtmlElement, type ScannedPage, textOf } from "../lib/build/html"
import { LANGUAGES } from "../lib/language/languages"
import { openJotDictionaryFor } from "../lib/language/openjot-dictionary"
import OpenJotHero from "./openjot/OpenJotHero.astro"
import { renderComponent } from "./testing/render"
import { scanComponent, withAttribute, withClass } from "./testing/scan"

function oneWithClass(page: ScannedPage, token: string): HtmlElement {
	const [element] = withClass(page, token)
	if (element === undefined) throw new Error(`the page rendered no .${token}`)
	return element
}

describe("the OpenJot hero's two actions and its anchors, in every Language", () => {
	for (const { language } of LANGUAGES) {
		const dictionary = openJotDictionaryFor(language)

		it(`makes the sign-up button the one primary action, aimed at the sign-up section (${language})`, async () => {
			const page = scanComponent(await renderComponent(OpenJotHero, { dictionary, language }))
			const primary = oneWithClass(page, "openjot-hero")
			expect(primary.tag).toBe("section")
			const [action] = withAttribute(page, "data-hero-primary")
			if (action === undefined) throw new Error("the hero rendered no primary action")
			expect(action.tag).toBe("a")
			expect(action.attributes["href"]).toBe("#testers")
			expect(textOf(page, action)).toBe(dictionary.testerButton)
			expect(action.attributes["class"]).toContain("bg-primary")
		})

		it(`names the phone #demo, the hero's second way in (${language})`, async () => {
			const page = scanComponent(await renderComponent(OpenJotHero, { dictionary, language }))
			const [link, ...others] = withAttribute(page, "href", "#demo")
			if (link === undefined || others.length > 0) throw new Error("the hero needs one #demo link")
			expect(textOf(page, link)).toBe(dictionary.demoStart)
			const [demo] = withAttribute(page, "id", "demo")
			if (demo === undefined) throw new Error("the hero rendered no #demo")
			expect(withAttribute(page, "data-phone")[0]?.ancestors).toContain(demo)
		})

		it(`keeps the sign-up and the #install anchor out of the hero, under its copy (${language})`, async () => {
			const page = scanComponent(await renderComponent(OpenJotHero, { dictionary, language }))
			expect(withClass(page, "openjot-signup")).toHaveLength(0)
			expect(withAttribute(page, "id", "install")).toHaveLength(0)
			expect(withAttribute(page, "id", "testers")).toHaveLength(0)
		})
	}
})
