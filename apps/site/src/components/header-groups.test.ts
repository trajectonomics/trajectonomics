import { describe, expect, it } from "bun:test"
import type { HtmlElement, ScannedPage } from "../lib/build/html"
import { elementsByTag, textOf } from "../lib/build/html"
import type { Language } from "../lib/language/language"
import { LANGUAGES, languageEntry, localizedPath } from "../lib/language/languages"
import {
	blogPathFor,
	DATA_PATH,
	DOCS_PATH,
	OPENJOT_PATH,
	OPENRETIRE_PATH,
	PLATFORM_PATH,
	SYNC_PATH,
} from "../lib/site"
import Header from "./Header.astro"
import { renderComponent } from "./testing/render"
import { scanComponent, withAttribute, withClass } from "./testing/scan"

/** The Site page a header is drawn for: one of the product pages, Sync or Platform, or none. */
type SitePage = "openretire" | "openjot" | "sync" | "platform" | undefined

/** The header as one Site page draws it, scanned. */
async function headerOn(language: Language, current?: SitePage): Promise<ScannedPage> {
	return scanComponent(
		await renderComponent(Header, {
			language,
			dictionary: languageEntry(language).dictionary,
			markCurrent: true,
			address: "/",
			current,
		}),
	)
}

/** The centre group whose summary reads `label`, or an error when the bar draws no such group. */
function groupNamed(page: ScannedPage, label: string): HtmlElement {
	const group = withClass(page, "header-menu-group").find((menu) =>
		page.elements.some(
			(element) =>
				element.tag === "summary" &&
				element.ancestors.includes(menu) &&
				textOf(page, element) === label,
		),
	)
	if (group === undefined) throw new Error(`the bar has no ${label} group`)
	return group
}

/** What a group lists, as a visitor reads it: the names, the notes, the addresses and the current ones. */
function listing(page: ScannedPage, group: HtmlElement) {
	const within = (elements: readonly HtmlElement[]) =>
		elements.filter((element) => element.ancestors.includes(group))
	const links = within(elementsByTag(page, "a"))
	return {
		names: within(withClass(page, "header-menu-name")).map((element) => textOf(page, element)),
		notes: within(withClass(page, "header-menu-note")).map((element) => textOf(page, element)),
		hrefs: links.map((link) => link.attributes["href"]),
		current: links
			.filter((link) => link.attributes["aria-current"] === "page")
			.map((link) => link.attributes["href"]),
	}
}

describe("the Site's grouped top bar", () => {
	for (const { language } of LANGUAGES) {
		const dictionary = languageEntry(language).dictionary

		it(`groups the sections as Apps, Platform and Learn, in that order (${language})`, async () => {
			const page = await headerOn(language)
			const apps = groupNamed(page, dictionary.appsMenuLabel)
			const learn = groupNamed(page, dictionary.learnMenuLabel)
			const platform = elementsByTag(page, "a").find(
				(anchor) => anchor.attributes["href"] === localizedPath(language, PLATFORM_PATH),
			)
			if (platform === undefined) throw new Error("the bar has no Platform link")
			expect(textOf(page, platform)).toBe(dictionary.platformLink)
			expect(platform.attributes["class"]?.split(/\s+/)).toContain("ds-nav-link")
			expect(page.elements.indexOf(apps)).toBeLessThan(page.elements.indexOf(platform))
			expect(page.elements.indexOf(platform)).toBeLessThan(page.elements.indexOf(learn))
		})

		it(`lists Apps as OpenRetire, OpenJot and Sync, each with the note that says what it is (${language})`, async () => {
			const page = await headerOn(language)
			const apps = listing(page, groupNamed(page, dictionary.appsMenuLabel))
			expect(apps.names).toEqual([
				dictionary.openretireLink,
				dictionary.openjotLink,
				dictionary.syncLink,
			])
			expect(apps.notes).toEqual([
				dictionary.openretireNote,
				dictionary.openjotNote,
				dictionary.syncNote,
			])
			expect(apps.hrefs).toEqual([
				localizedPath(language, OPENRETIRE_PATH),
				localizedPath(language, OPENJOT_PATH),
				localizedPath(language, SYNC_PATH),
			])
		})

		it(`lists Learn as Docs, Blog and Data, with no notes (${language})`, async () => {
			const page = await headerOn(language)
			const learn = listing(page, groupNamed(page, dictionary.learnMenuLabel))
			expect(learn.names).toEqual([dictionary.docsLink, dictionary.blogLink, dictionary.dataLink])
			expect(learn.notes).toEqual([])
			expect(learn.hrefs).toEqual([DOCS_PATH, blogPathFor(language), DATA_PATH])
		})

		it(`underlines the group and marks the item of the Site page it is on, and nothing else (${language})`, async () => {
			const sync = await headerOn(language, "sync")
			expect(withAttribute(sync, "data-current").map((element) => textOf(sync, element))).toEqual([
				dictionary.appsMenuLabel,
			])
			expect(listing(sync, groupNamed(sync, dictionary.appsMenuLabel)).current).toEqual([
				localizedPath(language, SYNC_PATH),
			])
			expect(listing(sync, groupNamed(sync, dictionary.learnMenuLabel)).current).toEqual([])

			const platform = await headerOn(language, "platform")
			expect(withAttribute(platform, "data-current")).toEqual([])
			const centre = withClass(platform, "ds-header-nav")[0]
			if (centre === undefined) throw new Error("the bar has no centre")
			const current = elementsByTag(platform, "a").filter(
				(anchor) =>
					anchor.ancestors.includes(centre) && anchor.attributes["aria-current"] !== undefined,
			)
			expect(current.map((anchor) => anchor.attributes["href"])).toEqual([
				localizedPath(language, PLATFORM_PATH),
			])
		})

		it(`marks one current link off OpenJot, and two on it, with the Language menu's own mark (${language})`, async () => {
			expect(withAttribute(await headerOn(language), "aria-current")).toHaveLength(1)
			const openjot = await headerOn(language, "openjot")
			expect(withAttribute(openjot, "aria-current")).toHaveLength(2)
			expect(listing(openjot, groupNamed(openjot, dictionary.appsMenuLabel)).current).toEqual([
				localizedPath(language, OPENJOT_PATH),
			])
		})
	}
})
