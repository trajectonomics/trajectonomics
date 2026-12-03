import { describe, expect, it } from "bun:test"
import { elementsByTag, textOf } from "../lib/build/html"
import type { Language } from "../lib/language/language"
import { LANGUAGES, languageEntry } from "../lib/language/languages"
import { orgDictionaryFor } from "../lib/language/org-dictionary"
import {
	blogPathFor,
	DATA_PATH,
	DEMO_PATH,
	DOCS_PATH,
	GITHUB_ORG_URL,
	GITHUB_REPO_URL,
	LICENCE_URL,
	OPENJOT_PATH,
	OPENRETIRE_PATH,
	SITE_NAME,
} from "../lib/site"
import { platformPrivacyUrl } from "../lib/site/platform"
import Footer from "./Footer.astro"
import { renderComponent } from "./testing/render"
import { headings, scanComponent, withClass } from "./testing/scan"

/** One Language's organisation footer, rendered and scanned, with the words it should show. */
async function organisationFooter(language: Language) {
	const dictionary = languageEntry(language).dictionary
	const org = orgDictionaryFor(language)
	const html = await renderComponent(Footer, {
		dictionary,
		org,
		language,
		address: "/",
		variant: "organisation",
	})
	return { page: scanComponent(html), dictionary, org }
}

describe("the organisation Footer component in every Language", () => {
	for (const { language } of LANGUAGES) {
		it(`keeps the brand block and the mascot, with no product fine print (${language})`, async () => {
			const { page, dictionary } = await organisationFooter(language)
			const footer = elementsByTag(page, "footer")[0]
			if (footer === undefined) throw new Error("no footer rendered")
			const shown = textOf(page, footer)
			expect(shown).toContain(SITE_NAME)
			expect(shown).toContain(dictionary.footerTagline)
			expect(withClass(page, "mascot-sit")).toHaveLength(1)
			expect(page.elements.some((element) => "data-facts" in element.attributes)).toBe(false)
			expect(shown).not.toContain(dictionary.footerDisclaimer)
			expect(shown).not.toContain(dictionary.releaseLine)
			expect(elementsByTag(page, "time")).toEqual([])
		})

		it(`lists the products, the source and the public pages, and the cookie reset (${language})`, async () => {
			const { page, dictionary, org } = await organisationFooter(language)
			const labels = withClass(page, "footer-label").map((element) => textOf(page, element))
			expect(labels).toEqual([org.footerProductsLabel, org.footerSourceLabel, org.footerMoreLabel])
			const links = withClass(page, "footer-link").map((element) => [
				textOf(page, element),
				element.attributes["href"],
			])
			expect(links).toEqual([
				[org.openRetireName, OPENRETIRE_PATH],
				[org.openJotName, OPENJOT_PATH],
				[org.footerLiveDemoLink, DEMO_PATH],
				[org.footerGithubLink, GITHUB_REPO_URL],
				[org.footerOrgLink, GITHUB_ORG_URL],
				[org.footerLicenceLink, LICENCE_URL],
				[org.footerDocsLink, DOCS_PATH],
				[org.footerBlogLink, blogPathFor(language)],
				[org.footerDataLink, DATA_PATH],
				[org.footerPrivacyLink, platformPrivacyUrl(language)],
				[dictionary.footerCookieLink, "/?consent=reset"],
			])
		})

		it(`keeps the wordmark decorative and the page's nav the header's (${language})`, async () => {
			const { page } = await organisationFooter(language)
			const wordmark = withClass(page, "footer-wordmark")[0]
			expect(wordmark?.attributes["aria-hidden"]).toBe("true")
			expect(wordmark?.attributes["data-text"]).toBe(SITE_NAME)
			expect(elementsByTag(page, "nav")).toEqual([])
			expect(headings(page)).toEqual([])
		})
	}
})
