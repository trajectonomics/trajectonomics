import { describe, expect, it } from "bun:test"
import { type HtmlElement, type ScannedPage, scriptElements, textOf } from "../lib/build/html"
import { unescapeText } from "../lib/build/html-tag"
import { LANGUAGES } from "../lib/language/languages"
import { openJotDictionaryFor } from "../lib/language/openjot-dictionary"
import { openJotPrivacyPolicyUrl, openJotTermsUrl } from "../lib/site/openjot"
import OpenJotStrip from "./openjot/OpenJotStrip.astro"
import { renderComponent } from "./testing/render"
import { scanComponent, withAttribute, withClass } from "./testing/scan"

function one(elements: readonly HtmlElement[], what: string): HtmlElement {
	const element = elements[0]
	expect(elements, `one ${what}`).toHaveLength(1)
	if (element === undefined) throw new Error(`the ${what} is missing`)
	return element
}

function text(page: ScannedPage, element: HtmlElement): string {
	return unescapeText(textOf(page, element)).trim()
}

describe("the OpenJot strip under the hero, in each Language", () => {
	for (const { language } of LANGUAGES) {
		const dictionary = openJotDictionaryFor(language)

		it(`names its section and states its four items in order (${language})`, async () => {
			const html = await renderComponent(OpenJotStrip, { dictionary, language })
			const page = scanComponent(html)
			one(withAttribute(page, "aria-labelledby", "openjot-strip"), "labelled section")
			const heading = one(withAttribute(page, "id", "openjot-strip"), "heading")
			expect(heading.tag).toBe("h2")
			expect(heading.attributes["class"]).toBe("sr-only")
			expect(text(page, heading)).toBe(dictionary.featuresHeading)
			const items = withClass(page, "openjot-strip-item")
			expect(items.map((item) => text(page, item))).toEqual([...dictionary.featureTitles])
		})

		it(`draws one decorative icon per item, and no number, picture or disclosure (${language})`, async () => {
			const html = await renderComponent(OpenJotStrip, { dictionary, language })
			const page = scanComponent(html)
			const icons = withClass(page, "openjot-strip-icon")
			expect(icons).toHaveLength(4)
			expect(icons.every((icon) => icon.attributes["aria-hidden"] === "true")).toBe(true)
			expect(page.elements.filter((element) => element.tag === "svg")).toHaveLength(4)
			expect(withClass(page, "feature-index")).toHaveLength(0)
			for (const tag of ["img", "figure", "figcaption", "details", "summary"]) {
				expect(page.elements.filter((element) => element.tag === tag)).toEqual([])
			}
			expect(
				page.elements.some((element) => (element.attributes["class"] ?? "").includes("mascot")),
			).toBe(false)
		})

		it(`lists the banking apps and links the policy and the terms in this Language (${language})`, async () => {
			const html = await renderComponent(OpenJotStrip, { dictionary, language })
			const page = scanComponent(html)
			expect(withClass(page, "openjot-app").map((app) => text(page, app))).toEqual([
				...dictionary.supportedApps,
			])
			const privacy = one(
				withAttribute(page, "href", openJotPrivacyPolicyUrl(language)),
				"privacy policy link",
			)
			expect(text(page, privacy)).toBe(dictionary.privacyPolicyLink)
			const terms = one(withAttribute(page, "href", openJotTermsUrl(language)), "terms link")
			expect(text(page, terms)).toBe(dictionary.termsLink)
			expect(scriptElements(html)).toEqual([])
		})
	}
})
