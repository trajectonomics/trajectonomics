import { describe, expect, it } from "bun:test"
import { elementsByTag, textOf } from "../lib/build/html"
import type { Language } from "../lib/language/language"
import { LANGUAGES, languageEntry, localizedPath } from "../lib/language/languages"
import { orgDictionaryFor } from "../lib/language/org-dictionary"
import {
	DOCS_PATH,
	GITHUB_ISSUES_URL,
	GITHUB_ORG_URL,
	LICENCE_URL,
	PLATFORM_PATH,
	SITE_NAME,
} from "../lib/site"
import Footer from "./Footer.astro"
import { renderComponent } from "./testing/render"
import { headings, scanComponent, withClass } from "./testing/scan"

/** One Language's product footer, rendered and scanned. */
async function productFooter(language: Language) {
	const dictionary = languageEntry(language).dictionary
	const org = orgDictionaryFor(language)
	const html = await renderComponent(Footer, { dictionary, org, language, address: "/" })
	return { page: scanComponent(html), dictionary }
}

describe("the product Footer component in every Language", () => {
	for (const { language } of LANGUAGES) {
		it(`renders one footer with the disclaimer first (${language})`, async () => {
			const { page, dictionary } = await productFooter(language)
			const footer = elementsByTag(page, "footer")[0]
			if (footer === undefined) throw new Error("no footer rendered")
			const disclaimer = page.elements.find(
				(element) =>
					element.tag === "p" &&
					element.ancestors.includes(footer) &&
					textOf(page, element) === dictionary.footerDisclaimer,
			)
			expect(disclaimer).toBeDefined()
		})

		it(`states the two facts above the disclaimer (${language})`, async () => {
			const { page, dictionary } = await productFooter(language)
			const footer = elementsByTag(page, "footer")[0]
			if (footer === undefined) throw new Error("no footer")
			const facts = page.elements.find((element) => "data-facts" in element.attributes)
			if (facts === undefined) throw new Error("no facts in the footer")
			expect(facts.ancestors).toContain(footer)
			const labels = elementsByTag(page, "dt").map((term) => textOf(page, term))
			const texts = elementsByTag(page, "dd").map((value) => textOf(page, value))
			expect(labels).toEqual([...dictionary.factLabels])
			expect(texts).toEqual([...dictionary.factTexts])
			expect(labels).toHaveLength(2)
			const disclaimer = page.elements.find(
				(element) => element.tag === "p" && textOf(page, element) === dictionary.footerDisclaimer,
			)
			if (disclaimer === undefined) throw new Error("no disclaimer")
			expect(page.elements.indexOf(facts)).toBeLessThan(page.elements.indexOf(disclaimer))
		})

		it(`links the licence and the organisation (${language})`, async () => {
			const { page, dictionary } = await productFooter(language)
			const links = elementsByTag(page, "a")
			const licence = links.find((element) => element.attributes["href"] === LICENCE_URL)
			const orgLink = links.find((element) => element.attributes["href"] === GITHUB_ORG_URL)
			if (licence === undefined || orgLink === undefined)
				throw new Error("a footer link is missing")
			expect(textOf(page, licence)).toBe(dictionary.licence)
			expect(textOf(page, orgLink)).toBe(dictionary.org)
		})

		it(`makes the disclaimer the footer's first paragraph, ahead of the brand and the columns (${language})`, async () => {
			const { page, dictionary } = await productFooter(language)
			const first = elementsByTag(page, "p")[0]
			if (first === undefined) throw new Error("no paragraph rendered")
			expect(textOf(page, first)).toBe(dictionary.footerDisclaimer)
		})

		it(`lists three labelled columns of links, and every link goes where it says (${language})`, async () => {
			const { page, dictionary } = await productFooter(language)
			const labels = withClass(page, "footer-label").map((element) => textOf(page, element))
			expect(labels).toEqual([
				dictionary.footerProductLabel,
				dictionary.footerSourceLabel,
				dictionary.footerHelpLabel,
			])
			const links = withClass(page, "footer-link").map((element) => [
				textOf(page, element),
				element.attributes["href"],
			])
			expect(links).toEqual([
				[dictionary.footerDocsLink, DOCS_PATH],
				[dictionary.footerPrivacyLink, localizedPath(language, PLATFORM_PATH)],
				[dictionary.footerCookieLink, "/?consent=reset"],
				[dictionary.org, GITHUB_ORG_URL],
				[dictionary.footerIssues, GITHUB_ISSUES_URL],
				[dictionary.licence, LICENCE_URL],
			])
		})

		it(`carries no CLI, skills, install or releases link and no release line (${language})`, async () => {
			const { page } = await productFooter(language)
			const hrefs = elementsByTag(page, "a").map((element) => element.attributes["href"] ?? "")
			for (const retired of [
				"/docs/cli/",
				"/docs/cli/installation/",
				"/tree/main/apps/cli",
				"/tree/main/skills/customer",
				"/releases",
			]) {
				expect(hrefs.some((href) => href.includes(retired))).toBe(false)
			}
			expect(elementsByTag(page, "time")).toEqual([])
		})

		it(`draws the wordmark as decoration, not a second brand link or a second nav (${language})`, async () => {
			const { page } = await productFooter(language)
			const wordmark = withClass(page, "footer-wordmark")[0]
			expect(wordmark?.attributes["aria-hidden"]).toBe("true")
			expect(wordmark?.attributes["data-text"]).toBe(SITE_NAME)
			expect(page.text.some((run) => run.text.trim() === SITE_NAME)).toBe(true)
			expect(elementsByTag(page, "nav")).toEqual([])
		})

		it(`renders no heading (${language})`, async () => {
			const { page } = await productFooter(language)
			expect(headings(page)).toEqual([])
		})

		it(`is the default footer, so a product page keeps it without naming it (${language})`, async () => {
			const dictionary = languageEntry(language).dictionary
			const org = orgDictionaryFor(language)
			const props = { dictionary, org, language, address: "/" }
			expect(await renderComponent(Footer, props)).toBe(
				await renderComponent(Footer, { ...props, variant: "product" }),
			)
		})
	}
})
