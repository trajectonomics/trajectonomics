import { describe, expect, it } from "bun:test"
import type { BuiltFile } from "./built-files"
import { TEST_TOKENS } from "./test-page"
import { checkThemeColour } from "./theme-colour"

/** The one paint every build writes: the light Theme's background in the fixture, with no device query. */
const PAINT = '<meta name="theme-color" content="#ffffff">'

/** One built page with the head a test hands it. */
function page(path: string, head = PAINT): BuiltFile {
	return {
		path,
		content: `<html lang="en" data-theme="dark"><head>${head}</head><body><main></main></body></html>`,
	}
}

/** The two homes and a Not-found page, so a test names the page it changes. */
function build(changed?: BuiltFile): readonly BuiltFile[] {
	return ["th/index.html", "index.html", "404.html"].map((path) =>
		changed?.path === path ? changed : page(path),
	)
}

function codes(files: readonly BuiltFile[] = build()): readonly string[] {
	return checkThemeColour(files, TEST_TOKENS).map((failure) => failure.code)
}

describe("the browser bar every build paints", () => {
	it("passes a page with one paint, at the shipped Theme's published background", () => {
		expect(codes()).toEqual([])
	})

	it("fails a page that carries no theme-color at all", () => {
		expect(codes(build(page("index.html", "")))).toEqual(["THEME_COLOUR_MISSING"])
	})

	it("fails a page that carries the paint twice", () => {
		expect(codes(build(page("index.html", `${PAINT}${PAINT}`)))).toEqual(["THEME_COLOUR_DUPLICATE"])
	})

	it("fails a page whose paint is a colour the Theme does not publish", () => {
		const wrong = PAINT.replace("#ffffff", "#111111")
		expect(codes(build(page("index.html", wrong)))).toEqual(["THEME_COLOUR_NOT_PUBLISHED"])
	})

	it("fails a paint under a device-scheme query, which one shipped Theme never states", () => {
		const device =
			'<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a0a0a">'
		expect(codes(build(page("404.html", device)))).toEqual(["THEME_COLOUR_MEDIA_NOT_SHIPPED"])
	})

	it("fails a paint under a media query no Theme names", () => {
		const screen = '<meta name="theme-color" media="screen" content="#0a0a0a">'
		expect(codes(build(page("th/index.html", screen)))).toEqual(["THEME_COLOUR_MEDIA_NOT_SHIPPED"])
	})

	it("names the Theme, the colour the build wrote and the colour the Theme publishes", () => {
		const failure = checkThemeColour(
			build(page("index.html", PAINT.replace("#ffffff", "#111111"))),
			TEST_TOKENS,
		)[0]
		expect(failure?.message).toContain("light")
		expect(failure?.message).toContain("#111111")
		expect(failure?.message).toContain("#ffffff")
		expect(failure?.path).toBe("/")
	})
})
