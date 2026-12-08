import { describe, expect, it } from "bun:test"
import { SITE_NAME } from "../site"
import { checkSiteLinks } from "./site-links"
import { heroCodes, heroHome } from "./testing/hero"
import { home } from "./testing/homes"

/** The organisation home, with the header's brand lockup the fixture does not carry. */
function orgHome(): string {
	return home("en").content.replace(
		"<nav>",
		`<nav><a href="/" aria-label="${SITE_NAME}">${SITE_NAME}</a>`,
	)
}

describe("the brand lockup of every page", () => {
	it("passes every Language home and OpenRetire page, whose brand lockup goes to its Language's address", () => {
		expect(heroCodes(checkSiteLinks)).toEqual([])
	})

	it("passes the organisation home, whose header carries the brand lockup", () => {
		expect(checkSiteLinks([{ path: "index.html", content: orgHome() }])).toEqual([])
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
})
