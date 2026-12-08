import { describe, expect, it } from "bun:test"
import { DOCS_PATH, LICENCE_URL } from "../site"
import type { BuiltFile } from "./built-files"
import { checkOrgFooter } from "./org-footer"
import { heroHome, heroHomes } from "./testing/hero"
import { home, homes } from "./testing/homes"

/** One Language's home with one part of its markup replaced. */
function edited(language: "en" | "th", pattern: RegExp, replacement: string): BuiltFile {
	const built = home(language)
	return { path: built.path, content: built.content.replace(pattern, replacement) }
}

/** One OpenRetire page, with the same replacement made in its footer. */
function editedPage(pattern: RegExp, replacement: string): BuiltFile {
	const built = heroHome("en")
	return { path: built.path, content: built.content.replace(pattern, replacement) }
}

/** The footer's Docs link, in its own list item, so the header's Docs link is left alone. */
const FOOTER_DOCS = new RegExp(`<li><a href="${DOCS_PATH}">Docs</a></li>`)

/** The footer's licence link, in its own list item. */
const FOOTER_LICENCE = new RegExp(`<li><a href="${LICENCE_URL}">AGPL-3.0-only</a></li>`)

describe("the organisation footer every page ends with", () => {
	it("passes every page, the Language homes and the OpenRetire pages alike", () => {
		expect(checkOrgFooter([...homes(), ...heroHomes()])).toEqual([])
	})

	it("fails a home whose products column lost its Docs link", () => {
		const failures = checkOrgFooter([edited("en", /<a href="\/docs\/">Docs<\/a>/, "")])
		expect(failures.map((failure) => failure.code)).toEqual(["ORG_FOOTER_LINK_MISSING"])
		expect(failures[0]?.message).toContain(DOCS_PATH)
	})

	it("fails an OpenRetire page whose footer lost its Docs link", () => {
		const failures = checkOrgFooter([editedPage(FOOTER_DOCS, "")])
		expect(failures.map((failure) => failure.code)).toEqual(["ORG_FOOTER_LINK_MISSING"])
	})

	it("fails an OpenRetire page whose footer lost its licence link", () => {
		const failures = checkOrgFooter([editedPage(FOOTER_LICENCE, "")])
		expect(failures.map((failure) => failure.code)).toEqual(["ORG_FOOTER_LINK_MISSING"])
		expect(failures[0]?.message).toContain(LICENCE_URL)
	})

	it("fails a home whose footer shows the column label in another word", () => {
		const failures = checkOrgFooter([
			edited("en", /<span>Open source<\/span>/, "<span>Code</span>"),
		])
		expect(failures.map((failure) => failure.code)).toEqual(["ORG_FOOTER_COLUMN_MISSING"])
	})

	it("judges the Not-found page's footer too, because every page ends with the same one", () => {
		const built = home("en")
		const notFound = { path: "404.html", content: built.content }
		expect(checkOrgFooter([notFound])).toEqual([])
		const missing = { path: "404.html", content: built.content.replace(FOOTER_DOCS, "") }
		expect(checkOrgFooter([missing]).map((failure) => failure.code)).toEqual([
			"ORG_FOOTER_LINK_MISSING",
		])
	})

	it("fails a page that carries a facts strip, which no footer states any more", () => {
		const built = home("en")
		const content = built.content.replace(
			"</footer>",
			"<dl data-facts><div><dt>Currency</dt><dd>Thai baht only, for now.</dd></div></dl></footer>",
		)
		expect(checkOrgFooter([{ path: built.path, content }]).map((failure) => failure.code)).toEqual([
			"ORG_FOOTER_FACTS_PRESENT",
		])
	})

	it("fails a page that carries a release line in its footer", () => {
		const built = home("en")
		const content = built.content.replace(
			"</footer>",
			'<p><time datetime="2026-11-28">28 Nov 2026</time></p></footer>',
		)
		expect(checkOrgFooter([{ path: built.path, content }]).map((failure) => failure.code)).toEqual([
			"ORG_FOOTER_RELEASE_LINE_PRESENT",
		])
	})
})
