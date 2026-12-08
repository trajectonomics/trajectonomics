import { describe, expect, test } from "bun:test"
import type { BuiltFile } from "./built-files"
import { checkTheme } from "./theme"

const PAGE = "cli/index.html"

/** A built page whose `<html>` carries `attributes` and whose body is `body`. */
function page(attributes = ' data-theme="light"', body = ""): BuiltFile {
	return { path: PAGE, content: `<!doctype html><html${attributes}><body>${body}</body></html>` }
}

function codesOf(files: readonly BuiltFile[]): readonly string[] {
	return checkTheme(files).map((failure) => failure.code)
}

describe("the Theme of a built page", () => {
	test("a page that declares the light Theme and offers no toggle reports no failure", () => {
		expect(codesOf([page()])).toEqual([])
	})

	test("a page whose <html> leaves out the light Theme is reported as THEME_NOT_LIGHT", () => {
		expect(codesOf([page(' lang="en"')])).toEqual(["THEME_NOT_LIGHT"])
		expect(codesOf([page(' data-theme="dark"')])).toEqual(["THEME_NOT_LIGHT"])
	})

	test("a document without an <html> element is reported as THEME_NOT_LIGHT", () => {
		expect(codesOf([{ path: PAGE, content: "<!doctype html><title>A page</title>" }])).toEqual([
			"THEME_NOT_LIGHT",
		])
	})

	test("a page whose <html> carries the dark class is reported as THEME_DARK_CLASS", () => {
		expect(codesOf([page(' data-theme="light" class="dark"')])).toEqual(["THEME_DARK_CLASS"])
		const withOthers = page(' data-theme="light" class="scroll-smooth dark"')
		expect(codesOf([withOthers])).toEqual(["THEME_DARK_CLASS"])
	})

	test("a dark class outside <html> is not the Theme and reports no failure", () => {
		expect(codesOf([page(undefined, '<div class="dark"></div>')])).toEqual([])
	})

	test("a page that still renders the theme toggle is reported as THEME_TOGGLE_PRESENT", () => {
		expect(codesOf([page(undefined, "<button data-theme-toggle></button>")])).toEqual([
			"THEME_TOGGLE_PRESENT",
		])
	})

	test("a non-HTML build file is ignored", () => {
		expect(codesOf([{ path: "api/search.json", content: '{"theme":"dark"}' }])).toEqual([])
	})

	test("each failure names the page it comes from", () => {
		const failures = checkTheme([page(' data-theme="dark" class="dark"')])
		expect(failures.map((failure) => failure.path)).toEqual([PAGE, PAGE])
	})
})

describe("a built redirect stub", () => {
	const STUB = "operators/index.html"

	test("is not a page, so it carries no Theme and is not reported", () => {
		const stub: BuiltFile = {
			path: STUB,
			content:
				'<!doctype html><title>Redirecting to: /cli/</title><meta http-equiv="refresh" content="0;url=/cli/">',
		}
		expect(checkTheme([stub])).toEqual([])
	})
})
