import { describe, expect, it } from "bun:test"
import { dictionaryFor } from "../language/languages"
import { DOCS_PATH } from "../site"
import type { BuiltFile } from "./built-files"
import { checkOrgFooter } from "./org-footer"
import { factsStrip } from "./testing/facts"
import { heroHomes } from "./testing/hero"
import { codes, home } from "./testing/homes"
import { releaseStrip } from "./testing/release"

/** One Language's organisation home with one part of its markup replaced. */
function edited(language: "en" | "th", pattern: RegExp, replacement: string): BuiltFile {
	const built = home(language)
	return { path: built.path, content: built.content.replace(pattern, replacement) }
}

describe("the organisation footer a home ends with", () => {
	it("passes every organisation home, whose three columns are its Dictionary's", () => {
		expect(codes(checkOrgFooter)).toEqual([])
	})

	it("fails a home whose products column lost its Docs link", () => {
		const failures = checkOrgFooter([edited("en", /<a href="\/docs\/">Docs<\/a>/, "")])
		expect(failures.map((failure) => failure.code)).toEqual(["ORG_FOOTER_LINK_MISSING"])
		expect(failures[0]?.message).toContain(DOCS_PATH)
	})

	it("fails a home whose footer shows the column label in another word", () => {
		const failures = checkOrgFooter([
			edited("en", /<span>Open source<\/span>/, "<span>Code</span>"),
		])
		expect(failures.map((failure) => failure.code)).toEqual(["ORG_FOOTER_COLUMN_MISSING"])
	})

	it("fails a home that carries a product footer's facts strip", () => {
		const built = home("en")
		const content = built.content.replace(
			"</footer>",
			`${factsStrip(dictionaryFor("en"))}</footer>`,
		)
		expect(checkOrgFooter([{ path: built.path, content }]).map((failure) => failure.code)).toEqual([
			"ORG_FOOTER_FACTS_PRESENT",
		])
	})

	it("fails a home that carries a product footer's release line", () => {
		const built = home("en")
		const content = built.content.replace("</footer>", `${releaseStrip("en")}</footer>`)
		expect(checkOrgFooter([{ path: built.path, content }]).map((failure) => failure.code)).toEqual([
			"ORG_FOOTER_RELEASE_LINE_PRESENT",
		])
	})

	it("leaves a product page alone, whose footer is not the organisation's", () => {
		expect(checkOrgFooter(heroHomes())).toEqual([])
	})
})
