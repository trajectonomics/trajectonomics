import { describe, expect, it } from "bun:test"
import { textOf } from "../lib/build/html"
import type { Language } from "../lib/language/language"
import { LANGUAGES, languageEntry, localizedPath } from "../lib/language/languages"
import { blogPathFor, DATA_PATH, DOCS_PATH, OPENJOT_PATH, OPENRETIRE_PATH } from "../lib/site"
import Header from "./Header.astro"
import { renderComponent } from "./testing/render"
import { scanComponent, withAttribute, withClass } from "./testing/scan"

/** The nav's OpenJot link, as the header renders it. */
async function linkOn(language: Language, current?: "openretire" | "openjot") {
	const page = scanComponent(
		await renderComponent(Header, {
			language,
			dictionary: languageEntry(language).dictionary,
			markCurrent: true,
			address: "/",
			current,
		}),
	)
	const link = withClass(page, "ds-nav-link").find(
		(element) => element.attributes["href"] === localizedPath(language, OPENJOT_PATH),
	)
	if (link === undefined) throw new Error("the OpenJot link is missing")
	return { page, link }
}

describe("the header's OpenJot link", () => {
	for (const { language } of LANGUAGES) {
		const dictionary = languageEntry(language).dictionary

		it(`links OpenJot by its name, and marks it only on its own page (${language})`, async () => {
			const off = await linkOn(language)
			expect(textOf(off.page, off.link)).toBe(dictionary.openjotLink)
			expect(off.link.attributes["aria-current"]).toBeUndefined()
			const on = await linkOn(language, "openjot")
			expect(on.link.attributes["aria-current"]).toBe("page")
		})

		it(`puts the nav links in the order OpenRetire, OpenJot, Data, Blog, Docs (${language})`, async () => {
			const { page } = await linkOn(language)
			const hrefs = withClass(page, "ds-nav-link")
				.filter((element) => element.tag === "a")
				.map((element) => element.attributes["href"])
			expect(hrefs).toEqual([
				localizedPath(language, OPENRETIRE_PATH),
				localizedPath(language, OPENJOT_PATH),
				DATA_PATH,
				blogPathFor(language),
				DOCS_PATH,
			])
		})

		it(`marks one current link off OpenJot, and two on it (${language})`, async () => {
			const off = await linkOn(language)
			expect(withAttribute(off.page, "aria-current")).toHaveLength(1)
			const on = await linkOn(language, "openjot")
			expect(withAttribute(on.page, "aria-current")).toHaveLength(2)
		})
	}
})
