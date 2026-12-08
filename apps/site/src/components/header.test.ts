import { describe, expect, it } from "bun:test"
import type { HtmlElement, ScannedPage } from "../lib/build/html"
import { elementsByTag, isInlineScript, textOf } from "../lib/build/html"
import type { Dictionary } from "../lib/language/dictionary"
import { currentLanguageName } from "../lib/language/dictionary"
import { LANGUAGES, languageEntry, localizedPath, otherLanguages } from "../lib/language/languages"
import { blogPathFor, DATA_PATH, DOCS_PATH, SITE_NAME } from "../lib/site"
import Header from "./Header.astro"
import { renderComponent } from "./testing/render"
import { headings, scanComponent, withAttribute, withClass } from "./testing/scan"

/** The attributes a header link carries, as the checks read them. */
interface LinkShape {
	readonly text: string
	readonly lang: string | undefined
	readonly hreflang: string | undefined
	readonly href: string | undefined
}

/** The header's disclosures, in document order: its two groups, then the Language menu. */
function menus(page: ScannedPage): readonly HtmlElement[] {
	return withAttribute(page, "data-header-menu")
}

/** The links one disclosure's panel holds, in document order. */
function linksIn(page: ScannedPage, menu: HtmlElement): readonly LinkShape[] {
	return elementsByTag(page, "a")
		.filter((anchor) => anchor.ancestors.includes(menu))
		.map((anchor) => ({
			text: textOf(page, anchor),
			lang: anchor.attributes["lang"],
			hreflang: anchor.attributes["hreflang"],
			href: anchor.attributes["href"],
		}))
}

/** The menu whose panel holds a link to `href`. */
function menuWith(page: ScannedPage, href: string): HtmlElement {
	const menu = menus(page).find((element) =>
		elementsByTag(page, "a").some(
			(anchor) => anchor.attributes["href"] === href && anchor.ancestors.includes(element),
		),
	)
	if (menu === undefined) throw new Error(`no header menu holds a link to ${href}`)
	return menu
}

/** The summary of one disclosure, whose text names the menu. */
function summaryOf(page: ScannedPage, menu: HtmlElement): HtmlElement {
	const summary = page.elements.find(
		(element) => element.tag === "summary" && element.ancestors.includes(menu),
	)
	if (summary === undefined) throw new Error("a header menu rendered no summary")
	return summary
}

/** The end column and the repository link it holds, or `undefined` when the bar lacks either. */
function barTools(page: ScannedPage): { end: HtmlElement; bar: HtmlElement } | undefined {
	const end = withClass(page, "ds-header-end")[0]
	if (end === undefined) return undefined
	const bar = withClass(page, "header-repo").find((element) => element.ancestors.includes(end))
	if (bar === undefined) return undefined
	return { end, bar }
}

/** The header element itself, found by the class the layout and the rules name. */
function headerOf(page: ScannedPage): HtmlElement {
	const header = page.elements.find((element) =>
		(element.attributes["class"] ?? "").split(/\s+/).includes("site-header"),
	)
	if (header === undefined) throw new Error("no site header rendered")
	return header
}

/** One rendered header, so each test names the variant it judges. */
async function renderHeader(language: string, dictionary: Dictionary, markCurrent: boolean) {
	return scanComponent(
		await renderComponent(Header, {
			language,
			dictionary,
			markCurrent,
			address: "/",
		}),
	)
}

describe("the Header component in every Language, current or not", () => {
	for (const { language } of LANGUAGES) {
		const dictionary = languageEntry(language).dictionary
		for (const markCurrent of [true, false]) {
			const variant = `${language}, markCurrent=${markCurrent}`

			it(`renders the page's header out of flow, with a nav and no heading (${variant})`, async () => {
				const page = await renderHeader(language, dictionary, markCurrent)
				const header = headerOf(page)
				expect(header.tag).toBe("header")
				const classes = (header.attributes["class"] ?? "").split(/\s+/)
				// The header is fixed, and takes the shared frame every static site draws.
				expect(classes).toContain("fixed")
				expect(classes).toContain("ds-header")
				const nav = elementsByTag(page, "nav")[0]
				if (nav === undefined) throw new Error("no nav rendered")
				expect(nav.ancestors.includes(header)).toBe(true)
				expect((nav.attributes["class"] ?? "").split(/\s+/)).toContain("ds-header-inner")
				expect(headings(page)).toEqual([])
			})

			it(`names the brand link after the Site and hides the artwork (${variant})`, async () => {
				const page = await renderHeader(language, dictionary, markCurrent)
				const brand = elementsByTag(page, "a").find(
					(element) =>
						element.attributes["aria-label"] === SITE_NAME &&
						element.attributes["href"] === localizedPath(language, "/"),
				)
				if (brand === undefined) throw new Error("no brand link rendered")
				const artwork = page.elements.find(
					(element) =>
						element.tag === "svg" &&
						element.ancestors.includes(brand) &&
						element.attributes["aria-hidden"] === "true",
				)
				expect(artwork).toBeDefined()
			})

			it(`links the docs, the blog and the data site by name (${variant})`, async () => {
				const page = await renderHeader(language, dictionary, markCurrent)
				const names = [DOCS_PATH, blogPathFor(language), DATA_PATH].map((href) => {
					const link = withAttribute(page, "href", href)[0]
					if (link === undefined) throw new Error(`the ${href} link is missing`)
					return textOf(page, link)
				})
				expect(names).toEqual([dictionary.docsLink, dictionary.blogLink, dictionary.dataLink])
			})

			it(`puts the Language menu after the repository link, at the end of the bar (${variant})`, async () => {
				const page = await renderHeader(language, dictionary, markCurrent)
				const menu = menuWith(page, `${localizedPath(language, "/")}?lang=${language}`)
				const tools = barTools(page)
				if (tools === undefined) throw new Error("the bar is missing its repository")
				expect(menu.ancestors.includes(tools.end)).toBe(true)
				expect(page.elements.indexOf(menu)).toBeGreaterThan(page.elements.indexOf(tools.bar))
			})

			it(`marks the current Language only when the page is its home (${variant})`, async () => {
				const page = await renderHeader(language, dictionary, markCurrent)
				const current = elementsByTag(page, "a").find(
					(element) =>
						element.attributes["lang"] === language &&
						element.attributes["href"] === `${localizedPath(language, "/")}?lang=${language}` &&
						element.attributes["aria-label"] === currentLanguageName(dictionary),
				)
				if (current === undefined) throw new Error("no current-Language link rendered")
				expect(textOf(page, current)).toBe(dictionary.languageName)
				expect(current.attributes["aria-current"]).toBe(markCurrent ? "page" : undefined)
			})

			it(`offers every Language by its own name in the Language menu (${variant})`, async () => {
				const page = await renderHeader(language, dictionary, markCurrent)
				const other = otherLanguages(language)[0]
				if (other === undefined) throw new Error("the Site speaks one Language only")
				const menu = menuWith(page, `${localizedPath(other.language, "/")}?lang=${other.language}`)
				const summary = summaryOf(page, menu)
				expect(textOf(page, summary)).toBe(dictionary.languageSwitchLabel)
				// The visible label is the reading Language; the accessible name says what the menu is.
				// WCAG 2.5.3 keeps the visible label in the name, so "EN" / "ไทย" stays at the end.
				expect(summary.attributes["aria-label"]).toBe(
					`${dictionary.languageMenuLabel}: ${dictionary.languageSwitchLabel}`,
				)
				expect(linksIn(page, menu)).toEqual(
					[languageEntry(language), ...otherLanguages(language)].map((entry) => ({
						text: entry.dictionary.languageName,
						lang: entry.language,
						hreflang: undefined,
						href: `${localizedPath(entry.language, "/")}?lang=${entry.language}`,
					})),
				)
			})

			it(`carries its inline menu script (${variant})`, async () => {
				const page = await renderHeader(language, dictionary, markCurrent)
				expect(page.elements.some(isInlineScript)).toBe(true)
			})
		}
	}
})
