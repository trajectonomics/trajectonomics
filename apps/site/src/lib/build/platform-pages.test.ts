import { describe, expect, it } from "bun:test"
import { PLATFORM_LANGUAGES, platformBuildFile } from "../language/platform-dictionary"
import type { BuiltFile } from "./built-files"
import { checkPlatformPages } from "./platform-pages"

/** The two Platform pages a healthy build writes, each declaring its Language. */
function pages(): readonly BuiltFile[] {
	return PLATFORM_LANGUAGES.map((entry) => ({
		path: platformBuildFile(entry.language),
		content: `<html lang="${entry.language}"><body></body></html>`,
	}))
}

/** The distinct codes the check reports, so a test names the condition. */
function codes(files: readonly BuiltFile[]): readonly string[] {
	return checkPlatformPages(files).map((failure) => failure.code)
}

describe("the Platform page's two build files", () => {
	it("passes a build that wrote both Languages", () => {
		expect(codes(pages())).toEqual([])
	})

	it("fails a build that wrote no Thai page", () => {
		const thai = platformBuildFile("th")
		expect(codes(pages().filter((file) => file.path !== thai))).toEqual(["PLATFORM_PAGE_MISSING"])
	})

	it("fails a page that declares another Language", () => {
		const [first, ...rest] = pages()
		if (first === undefined) throw new Error("the Site speaks no Language")
		expect(codes([{ ...first, content: '<html lang="xx">' }, ...rest])).toEqual([
			"LANGUAGE_NOT_DECLARED",
		])
	})
})
