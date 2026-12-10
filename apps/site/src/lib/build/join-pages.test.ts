import { describe, expect, it } from "bun:test"
import { JOIN_LANGUAGES, joinBuildFile } from "../language/join-dictionary"
import type { BuiltFile } from "./built-files"
import { checkJoinPages } from "./join-pages"

const NOINDEX = '<meta name="robots" content="noindex">'

/** The two Join pages a healthy build writes: each declares its Language, is not indexed, and runs no script. */
function pages(): readonly BuiltFile[] {
	return JOIN_LANGUAGES.map((entry) => ({
		path: joinBuildFile(entry.language),
		content: `<html lang="${entry.language}"><head>${NOINDEX}</head><body></body></html>`,
	}))
}

/** The distinct codes the check reports, so a test names the condition. */
function codes(files: readonly BuiltFile[]): readonly string[] {
	return checkJoinPages(files).map((failure) => failure.code)
}

/** The build with every page, except that `page` stands in for the page at its own path. */
function build(page?: BuiltFile): readonly BuiltFile[] {
	return pages().map((built) => (page?.path === built.path ? page : built))
}

describe("the Join page's two build files", () => {
	it("passes a build that wrote both Languages, not indexed and script-free", () => {
		expect(codes(pages())).toEqual([])
	})

	it("fails a build that wrote no Thai page", () => {
		const thai = joinBuildFile("th")
		expect(codes(pages().filter((file) => file.path !== thai))).toEqual(["JOIN_PAGE_MISSING"])
	})

	it("fails a Join page that carries a script", () => {
		const path = joinBuildFile("en")
		const page: BuiltFile = {
			path,
			content: `<html lang="en"><head>${NOINDEX}<script>send(location.href)</script></head><body></body></html>`,
		}
		expect(codes(build(page))).toEqual(["JOIN_PAGE_HAS_SCRIPT"])
	})

	it("fails a Join page that carries a Structured data script", () => {
		const path = joinBuildFile("en")
		const page: BuiltFile = {
			path,
			content: `<html lang="en"><head>${NOINDEX}<script type="application/ld+json">{}</script></head><body></body></html>`,
		}
		expect(codes(build(page))).toEqual(["JOIN_PAGE_HAS_SCRIPT"])
	})

	it("fails a Join page that asks to be indexed", () => {
		const path = joinBuildFile("en")
		const page: BuiltFile = {
			path,
			content: '<html lang="en"><head></head><body></body></html>',
		}
		expect(codes(build(page))).toEqual(["NOINDEX_MISSING"])
	})

	it("fails a page that declares another Language", () => {
		const [first, ...rest] = pages()
		if (first === undefined) throw new Error("the Site speaks no Language")
		expect(
			codes([{ ...first, content: `<html lang="xx"><head>${NOINDEX}</head></html>` }, ...rest]),
		).toEqual(["LANGUAGE_NOT_DECLARED"])
	})
})
