import { describe, expect, it } from "bun:test"
import { type HtmlElement, type ScannedPage, scriptElements, textOf } from "../lib/build/html"
import { unescapeText } from "../lib/build/html-tag"
import type { Language } from "../lib/language/language"
import { LANGUAGES } from "../lib/language/languages"
import { openJotDictionaryFor } from "../lib/language/openjot-dictionary"
import {
	OPENJOT_TESTER_GROUP_URL,
	OPENJOT_TESTER_OPT_IN_URL,
	OPENJOT_TESTERS_URL,
	openJotPrivacyPolicyUrl,
} from "../lib/site/openjot"
import OpenJotHero from "./openjot/OpenJotHero.astro"
import OpenJotSignup from "./openjot/OpenJotSignup.astro"
import { renderComponent } from "./testing/render"
import { scanComponent, withAttribute, withClass } from "./testing/scan"

function one(elements: readonly HtmlElement[], what: string): HtmlElement {
	const element = elements[0]
	expect(elements, `one ${what}`).toHaveLength(1)
	if (element === undefined) throw new Error(`the ${what} is missing`)
	return element
}

function text(page: ScannedPage, element: HtmlElement): string {
	return unescapeText(textOf(page, element))
}

function inside(page: ScannedPage, ancestor: HtmlElement, token: string): HtmlElement {
	return one(
		page.elements.filter(
			(element) =>
				element.ancestors.includes(ancestor) &&
				(element.attributes["class"] ?? "").split(/\s+/).includes(token),
		),
		token,
	)
}

/** The hero, which holds the sign-up and the steps, as a scanned page, in each Language the Site builds. */
async function rendered(language: Language) {
	const dictionary = openJotDictionaryFor(language)
	const html = await renderComponent(OpenJotHero, { dictionary, language })
	return { page: scanComponent(html), html, dictionary }
}

describe("the OpenJot tester sign-up form", () => {
	for (const { language } of LANGUAGES) {
		it(`sits in the hero's copy, with one id and no section of its own (${language})`, async () => {
			const { page } = await rendered(language)
			const signup = one(withAttribute(page, "id", "testers"), "sign-up block")
			expect(signup.tag).toBe("div")
			expect(signup.ancestors.some((ancestor) => "data-hero" in ancestor.attributes)).toBe(true)
			expect(page.elements.filter((element) => element.tag === "section")).toHaveLength(1)
			expect(
				page.elements.some((element) =>
					(element.attributes["class"] ?? "").includes("section-surface"),
				),
			).toBe(false)
		})

		it(`posts one required email to the Worker, with no script (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			const form = one(withClass(page, "openjot-tester-form"), "form")
			expect(form.attributes["method"]).toBe("post")
			expect(form.attributes["action"]).toBe(OPENJOT_TESTERS_URL)
			const email = one(withAttribute(page, "name", "email"), "email field")
			expect(email.tag).toBe("input")
			expect(email.attributes["type"]).toBe("email")
			expect(email.attributes["required"]).toBe("")
			expect(email.attributes["maxlength"]).toBe("254")
			expect(email.attributes["autocomplete"]).toBe("email")
			expect(email.attributes["placeholder"]).toBe(dictionary.testerEmailPlaceholder)
			const label = one(
				withAttribute(page, "for", email.attributes["id"] ?? "tester-email"),
				"email label",
			)
			expect(text(page, label)).toBe(dictionary.testerEmailLabel)
		})

		it(`carries no script of its own, so the form works without one (${language})`, async () => {
			const dictionary = openJotDictionaryFor(language)
			const html = await renderComponent(OpenJotSignup, { dictionary, language })
			expect(scriptElements(html)).toEqual([])
		})

		it(`sends the page Language and hides the bot field (${language})`, async () => {
			const { page } = await rendered(language)
			const lang = one(withAttribute(page, "name", "lang"), "language field")
			expect(lang.attributes["type"]).toBe("hidden")
			expect(lang.attributes["value"]).toBe(language)
			const website = one(withAttribute(page, "name", "oj_hp_7"), "honeypot field")
			expect(website.attributes["type"]).toBe("text")
			expect(website.attributes["tabindex"]).toBe("-1")
			expect(website.attributes["autocomplete"]).toBe("off")
			expect(
				website.ancestors.some(
					(ancestor) =>
						ancestor.attributes["aria-hidden"] === "true" &&
						(ancestor.attributes["class"] ?? "").split(/\s+/).includes("openjot-tester-honey"),
				),
			).toBe(true)
		})

		it(`shows a result through :target and hides the form on thanks (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			const thanks = one(withAttribute(page, "id", "tester-thanks"), "thanks message")
			const error = one(withAttribute(page, "id", "tester-error"), "error message")
			const form = one(withClass(page, "openjot-tester-form"), "form")
			expect(thanks.tag).toBe("div")
			expect((thanks.attributes["class"] ?? "").split(/\s+/)).toContain("openjot-tester-message")
			expect(thanks.attributes["role"]).toBe("status")
			expect(error.attributes["role"]).toBe("status")
			const thanksText = inside(page, thanks, "openjot-tester-thanks-text")
			expect(text(page, thanksText)).toBe(dictionary.testerThanks)
			expect(text(page, error)).toBe(dictionary.testerError)
			expect(page.elements.indexOf(thanks)).toBeLessThan(page.elements.indexOf(form))
			expect(page.elements.indexOf(error)).toBeLessThan(page.elements.indexOf(form))
		})

		it(`finishes the sign-up with the group and the Play opt-in, in that order (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			const thanks = one(withAttribute(page, "id", "tester-thanks"), "thanks message")
			const links = page.elements.filter(
				(element) => element.tag === "a" && element.ancestors.includes(thanks),
			)
			expect(links.map((link) => link.attributes["href"])).toEqual([
				OPENJOT_TESTER_GROUP_URL,
				OPENJOT_TESTER_OPT_IN_URL,
			])
			expect(links.map((link) => text(page, link))).toEqual([
				`${dictionary.testerGroupLink}${dictionary.testerNewTabHint}`,
				`${dictionary.testerOptInLink}${dictionary.testerNewTabHint}`,
			])
			for (const link of links) {
				expect({ target: link.attributes["target"], rel: link.attributes["rel"] }).toEqual({
					target: "_blank",
					rel: "noopener",
				})
			}
			for (const href of [OPENJOT_TESTER_GROUP_URL, OPENJOT_TESTER_OPT_IN_URL]) {
				expect(withAttribute(page, "href", href)).toHaveLength(1)
			}
			const actions = inside(page, thanks, "openjot-tester-actions")
			const sameAccount = inside(page, thanks, "openjot-tester-same-account")
			expect(text(page, sameAccount)).toBe(dictionary.testerSameAccount)
			expect(page.elements.indexOf(actions)).toBeLessThan(page.elements.indexOf(sameAccount))
		})

		it(`pairs the three steps and links the privacy note (${language})`, async () => {
			const { page, dictionary } = await rendered(language)
			const steps = withClass(page, "openjot-step")
			expect(steps).toHaveLength(3)
			for (const [index, step] of steps.entries()) {
				expect(text(page, inside(page, step, "openjot-step-title"))).toBe(
					dictionary.testerStepTitles[index] ?? "",
				)
				expect(text(page, inside(page, step, "openjot-step-copy"))).toBe(
					dictionary.testerStepCopies[index] ?? "",
				)
			}
			const note = one(withClass(page, "openjot-tester-note"), "privacy note")
			expect(text(page, note)).toContain(dictionary.testerNote)
			const link = inside(page, note, "openjot-link")
			expect(link.attributes["href"]).toBe(openJotPrivacyPolicyUrl(language))
			expect(text(page, link)).toBe(dictionary.testerPrivacyLink)
		})
	}
})
