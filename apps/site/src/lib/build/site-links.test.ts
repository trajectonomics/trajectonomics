import { describe, expect, it } from "bun:test"
import { dictionaryFor } from "../language/languages"
import { GITHUB_ORG_URL, GITHUB_SKILLS_URL, SITE_NAME, SKILLS_LICENCE_URL } from "../site"
import { checkSiteLinks } from "./site-links"
import { heroCodes, heroHome } from "./testing/hero"
import { home } from "./testing/homes"

const DICTIONARY = dictionaryFor("en")

/** The organisation home, with the header's brand lockup the fixture does not carry. */
function orgHome(): string {
	return home("en").content.replace(
		"<nav>",
		`<nav><a href="/" aria-label="${SITE_NAME}">${SITE_NAME}</a>`,
	)
}

describe("the named links of the footer", () => {
	it("passes every Language home, whose named links go where they say", () => {
		expect(heroCodes(checkSiteLinks)).toEqual([])
	})

	it("fails a skills link that goes to the organisation instead of the skills repository", () => {
		const page = heroHome("en")
		const content = page.content.replace(
			`<a href="${GITHUB_SKILLS_URL}">${DICTIONARY.footerSkillsRepo}</a>`,
			`<a href="${GITHUB_ORG_URL}">${DICTIONARY.footerSkillsRepo}</a>`,
		)
		expect(heroCodes(checkSiteLinks, { path: page.path, content })).toEqual(["LINK_HREF_MISMATCH"])
	})

	it("fails a licence link that does not open the skills repository's LICENSE", () => {
		const page = heroHome("en")
		const content = page.content.replace(
			`href="${SKILLS_LICENCE_URL}"`,
			`href="${GITHUB_SKILLS_URL}"`,
		)
		expect(heroCodes(checkSiteLinks, { path: page.path, content })).toEqual(["LINK_HREF_MISMATCH"])
	})

	it("fails a brand lockup that links a Language build path instead of the address", () => {
		const page = heroHome("en")
		const content = page.content.replace(
			'href="/" aria-label="trajectonomics"',
			'href="/th/" aria-label="trajectonomics"',
		)
		expect(heroCodes(checkSiteLinks, { path: page.path, content })).toEqual([
			"WORDMARK_HREF_MISMATCH",
		])
	})

	it("fails a page with no brand link at all", () => {
		const page = heroHome("en")
		const content = page.content.replace(' aria-label="trajectonomics"', "")
		expect(heroCodes(checkSiteLinks, { path: page.path, content })).toEqual(["WORDMARK_MISSING"])
	})

	it("leaves the organisation footer's own links to the organisation footer rule", () => {
		// The organisation footer names neither the skills repository nor the product's licence, and
		// the product footer's named links are not its to carry (ADR 0045).
		expect(checkSiteLinks([{ path: "index.html", content: orgHome() }])).toEqual([])
	})
})
