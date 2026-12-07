import { describe, expect, it } from "bun:test"
import { ABSOLUTE_CLEAN_URL, localizedUrl } from "../language/languages"
import { SITE_ORIGIN } from "../site"
import { checkHreflang } from "./hreflang"
import { codes, edited, entryAt, homes } from "./testing/homes"

const HOME = entryAt(0).language
const OTHER = entryAt(1).language

/** The x-default alternate a home carries, so a test can point it somewhere else. */
const DEFAULT = /<link rel="alternate" hreflang="x-default"[^>]*>/

/** The alternate a home names for the other Language, so a test can drop or change it. */
const OTHER_ALTERNATE = new RegExp(`<link rel="alternate" hreflang="${OTHER}"[^>]*>`)

describe("the alternates of a Language home", () => {
	it("passes homes that name their own canonical and all three alternates", () => {
		expect(codes(checkHreflang)).toEqual([])
	})

	it("fails a home that advertises no alternate at all", () => {
		expect(codes(checkHreflang, edited(HOME, DEFAULT, ""))).toEqual(["HREFLANG_MISSING"])
	})

	it("fails a home that advertises x-default twice", () => {
		const extra = `<link rel="alternate" hreflang="x-default" href="${ABSOLUTE_CLEAN_URL}">`
		expect(codes(checkHreflang, edited(HOME, /<head>/, `<head>${extra}`))).toEqual([
			"HREFLANG_DUPLICATE",
		])
	})

	it("fails an alternate that names a path no page answers at", () => {
		expect(
			codes(
				checkHreflang,
				edited(HOME, DEFAULT, '<link rel="alternate" hreflang="x-default" href="/nowhere/">'),
			),
		).toEqual(["HREFLANG_TARGET"])
	})

	it("fails an x-default that names the Thai copy rather than the English page", () => {
		expect(
			codes(
				checkHreflang,
				edited(
					HOME,
					DEFAULT,
					`<link rel="alternate" hreflang="x-default" href="${localizedUrl("th", "/")}">`,
				),
			),
		).toEqual(["HREFLANG_TARGET"])
	})

	it("fails an alternate on another origin, which names another site", () => {
		expect(
			codes(
				checkHreflang,
				edited(
					HOME,
					DEFAULT,
					'<link rel="alternate" hreflang="x-default" href="https://example.com/">',
				),
			),
		).toEqual(["HREFLANG_TARGET"])
	})

	it("fails an alternate that is relative rather than path-absolute or absolute", () => {
		expect(
			codes(
				checkHreflang,
				edited(HOME, DEFAULT, '<link rel="alternate" hreflang="x-default" href="">'),
			),
		).toEqual(["HREFLANG_TARGET"])
	})

	it("passes a path-absolute alternate, which needs no origin", () => {
		const pathAbsolute = homes().map((file) => ({
			path: file.path,
			content: file.content.replaceAll(SITE_ORIGIN, ""),
		}))
		expect(checkHreflang(pathAbsolute).map((failure) => failure.code)).toEqual([])
	})

	it("fails a home that names no alternate for the other Language", () => {
		expect(codes(checkHreflang, edited(HOME, OTHER_ALTERNATE, ""))).toEqual(["HREFLANG_MISSING"])
	})

	it("fails a home whose alternate for the other Language points at the wrong copy", () => {
		expect(
			codes(
				checkHreflang,
				edited(
					HOME,
					OTHER_ALTERNATE,
					`<link rel="alternate" hreflang="${OTHER}" href="${localizedUrl("th", "/")}">`,
				),
			),
		).toEqual(["HREFLANG_TARGET"])
	})

	it("fails an alternate for a Language the Site does not build", () => {
		const extra = `<link rel="alternate" hreflang="fr" href="${SITE_ORIGIN}/fr/">`
		expect(codes(checkHreflang, edited(HOME, /<head>/, `<head>${extra}`))).toEqual([
			"HREFLANG_LANGUAGE_ALTERNATE",
		])
	})
})
