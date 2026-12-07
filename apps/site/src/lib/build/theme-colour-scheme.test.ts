import { describe, expect, it } from "bun:test"
import type { BuiltFile } from "./built-files"
import { checkThemeColourScheme } from "./theme-colour-scheme"

/** A page that links the fixture stylesheet. */
const PAGE = `<!DOCTYPE html><html lang="en" data-theme="dark"><head><link rel="stylesheet" href="/_astro/site.css"></head><body><main></main></body></html>`

/** The shipped Theme's own declaration, the way the Site's stylesheet writes it. */
const LIGHT = '[data-theme="light"]{color-scheme:light}'

/** One built Site of a page and the stylesheet it loads. */
function build(css = LIGHT): readonly BuiltFile[] {
	return [
		{ path: "index.html", content: PAGE },
		{ path: "_astro/site.css", content: css },
	]
}

function codes(files: readonly BuiltFile[] = build()): readonly string[] {
	return checkThemeColourScheme(files).map((failure) => failure.code)
}

describe("the `color-scheme` the shipped Theme declares", () => {
	it("passes a stylesheet that states the `color-scheme` of the Theme every build ships", () => {
		expect(codes()).toEqual([])
	})

	it("fails a stylesheet that states no `color-scheme` at all", () => {
		expect(codes(build(""))).toEqual(["THEME_COLOUR_SCHEME_MISSING"])
	})

	it("fails a stylesheet that states only the dark Theme's `color-scheme`", () => {
		expect(codes(build('[data-theme="dark"]{color-scheme:dark}'))).toEqual([
			"THEME_COLOUR_SCHEME_MISSING",
		])
	})

	it("passes when a sheet the page imports states it, not only the sheet it links", () => {
		const files = [
			{ path: "index.html", content: PAGE },
			{ path: "_astro/site.css", content: '@import "./scheme.css";body{color:red}' },
			{ path: "_astro/scheme.css", content: LIGHT },
		]
		expect(codes(files)).toEqual([])
	})

	it("names the `color-scheme` owed, and the page that paints without it", () => {
		const [failure] = checkThemeColourScheme(build(""))
		expect(failure?.path).toBe("/")
		expect(failure?.message).toContain("color-scheme: light")
	})
})
