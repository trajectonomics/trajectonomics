import { describe, expect, test } from "bun:test"
import type { BuiltFile } from "./built-files"
import { checkLandingPage, LANDING_PAGE_FILE } from "./landing-page"
import { SEARCH_INDEX_FILE } from "./search-index"

const OPERATOR_LINK = '<a href="/docs/cli/">Use traj: install it and get your first answer</a>'
const CONTRIBUTE_LINK =
	'<a href="/docs/contribute/">For Contributors: help make the tax rules right</a>'
/** The hero's two start links lead into the Tabs too, but they sit outside the audiences section. */
const START_LINK = '<a href="/docs/cli/">Start with traj</a>'
const SECONDARY_LINK = '<a href="/docs/contribute/">Contribute to the tax rules</a>'

function landingPage(body: string, head = ""): BuiltFile {
	return {
		path: LANDING_PAGE_FILE,
		content: `<!doctype html><head><title>Docs</title>${head}</head><body>${body}</body>`,
	}
}

function searchIndex(pageIds: readonly string[]): BuiltFile {
	const docs = Object.fromEntries(
		pageIds.map((pageId, position) => [String(position), { page_id: pageId, type: "page" }]),
	)
	return {
		path: SEARCH_INDEX_FILE,
		content: JSON.stringify({
			type: "advanced",
			internalDocumentIDStore: { internalIdToId: pageIds },
			docs: { count: pageIds.length, docs },
		}),
	}
}

/** The Landing Page body: its hero's start links, then the audiences section holding `entries`. */
function landingBody(entries: string): string {
	return `<div id="landing-body"><h1>Docs</h1>${START_LINK}${SECONDARY_LINK}<section id="audiences">${entries}</section></div>`
}

function codesOf(files: readonly BuiltFile[]): readonly string[] {
	return checkLandingPage(files).map((failure) => failure.code)
}

const TWO_ENTRIES = landingBody(`${OPERATOR_LINK}${CONTRIBUTE_LINK}`)

describe("the built Landing Page", () => {
	test("a page with one link to each Tab in its audiences section and no redirect reports no failure", () => {
		expect(codesOf([landingPage(TWO_ENTRIES), searchIndex(["/docs/cli"])])).toEqual([])
	})

	test("a page that is a meta refresh is reported as LANDING_PAGE_REDIRECT", () => {
		const stub = landingPage(TWO_ENTRIES, '<meta http-equiv="refresh" content="0;url=/docs/cli/">')

		expect(codesOf([stub])).toEqual(["LANDING_PAGE_REDIRECT"])
	})

	test("a page whose audiences section misses the link to a Tab is reported as LANDING_PAGE_LINKS", () => {
		expect(codesOf([landingPage(landingBody(OPERATOR_LINK))])).toEqual(["LANDING_PAGE_LINKS"])
	})

	test("a page with no audiences section is reported as LANDING_PAGE_LINKS", () => {
		const bare = `<div id="landing-body"><h1>Docs</h1>${START_LINK}${SECONDARY_LINK}</div>`

		expect(codesOf([landingPage(bare)])).toEqual(["LANDING_PAGE_LINKS"])
	})

	test("a third link into a Tab inside the audiences section is reported as LANDING_PAGE_LINKS", () => {
		const extra = '<a href="/docs/cli/installation/">Installation</a>'

		expect(
			codesOf([landingPage(landingBody(`${OPERATOR_LINK}${CONTRIBUTE_LINK}${extra}`))]),
		).toEqual(["LANDING_PAGE_LINKS"])
	})

	test("the same Tab linked twice inside the audiences section is reported as LANDING_PAGE_LINKS", () => {
		expect(codesOf([landingPage(landingBody(`${OPERATOR_LINK}${OPERATOR_LINK}`))])).toEqual([
			"LANDING_PAGE_LINKS",
		])
	})

	test("links outside the audiences section, such as the header's Tabs and the hero's start links, do not count", () => {
		const header = [
			'<header id="nd-nav">',
			'<a href="/">Trajectonomics Docs</a>',
			'<a href="/docs/cli/">CLI &amp; Quickstart</a>',
			'<a href="/docs/contribute/">Contribute</a>',
			"</header>",
		].join("")

		expect(codesOf([landingPage(`${header}${TWO_ENTRIES}`)])).toEqual([])
	})

	test("a search index with an entry for the Landing Page is reported as LANDING_PAGE_INDEXED", () => {
		expect(codesOf([landingPage(TWO_ENTRIES), searchIndex(["/docs/cli", "/docs/"])])).toEqual([
			"LANDING_PAGE_INDEXED",
		])
	})

	test("a search index with the landing page id is reported as LANDING_PAGE_INDEXED", () => {
		expect(codesOf([landingPage(TWO_ENTRIES), searchIndex(["/docs"])])).toEqual([
			"LANDING_PAGE_INDEXED",
		])
	})

	test("a missing page is left to the required-pages check", () => {
		expect(codesOf([searchIndex(["/docs/cli"])])).toEqual([])
	})
})
