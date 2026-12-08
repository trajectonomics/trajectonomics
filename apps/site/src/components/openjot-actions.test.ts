import { describe, expect, it } from "bun:test"
import type { HtmlElement, ScannedPage } from "../lib/build/html"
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

describe("the OpenJot page's sign-up and its #install anchor in every Language", () => {
	for (const { language } of LANGUAGES) {
		const dictionary = openJotDictionaryFor(language)

		it(`keeps the tester sign-up inside the hero, with no button above it (${language})`, async () => {
			const page = scanComponent(await renderComponent(OpenJotHero, { dictionary, language }))
			const signup = oneWithClass(page, "openjot-signup")
			expect(withAttribute(page, "class", "openjot-actions")).toHaveLength(0)
			expect(withAttribute(page, "href", "#testers")).toHaveLength(0)
			expect(signup.attributes["id"]).toBe("testers")
			expect(signup.ancestors.some((ancestor) => "data-hero" in ancestor.attributes)).toBe(true)
			expect(withAttribute(page, "id", "testers")).toHaveLength(1)
		})

		it(`puts the #install anchor on the hero's copy column, around the sign-up (${language})`, async () => {
			const page = scanComponent(await renderComponent(OpenJotHero, { dictionary, language }))
			const installs = withAttribute(page, "id", "install")
			expect(installs).toHaveLength(1)
			const [install] = installs
			if (install === undefined) throw new Error("the hero rendered no #install block")
			expect((install.attributes["class"] ?? "").split(/\s+/)).toContain("hero-rise")
			expect(oneWithClass(page, "openjot-signup").ancestors).toContain(install)
		})
	}
})
