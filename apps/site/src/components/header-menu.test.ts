import { describe, expect, it } from "bun:test"
import type { HtmlElement, ScannedPage } from "../lib/build/html"
import { elementsByTag, textOf } from "../lib/build/html"
import { LANGUAGES, languageEntry, localizedPath } from "../lib/language/languages"
import {
	blogPathFor,
	DATA_PATH,
	DOCS_PATH,
	OPENJOT_PATH,
	OPENRETIRE_PATH,
	PLATFORM_PATH,
	STAR_REPOS,
	SYNC_PATH,
} from "../lib/site"
import { STAR_SNAPSHOT } from "../lib/site/star-snapshot"
import { formatStarCount } from "../lib/site/stars"
import Header from "./Header.astro"
import { renderComponent } from "./testing/render"
import { scanComponent } from "./testing/scan"

/** The one element carrying a class token. */
function withToken(page: ScannedPage, token: string): HtmlElement | undefined {
	return page.elements.find((element) =>
		(element.attributes["class"] ?? "").split(/\s+/).includes(token),
	)
}

/** The rendered header, scanned, for one Language. */
async function pageOf(language: (typeof LANGUAGES)[number]["language"]): Promise<ScannedPage> {
	return scanComponent(
		await renderComponent(Header, {
			language,
			dictionary: languageEntry(language).dictionary,
			markCurrent: true,
			address: "/",
			current: undefined,
		}),
	)
}

describe("the header's phone menu", () => {
	for (const { language } of LANGUAGES) {
		const dictionary = languageEntry(language).dictionary

		it(`opens from a named button into the panel that holds the bar's sections (${language})`, async () => {
			const page = await pageOf(language)
			const button = withToken(page, "ds-menu-button")
			if (button === undefined) throw new Error("the header has no menu button")
			expect(button.tag).toBe("button")
			expect(button.attributes["popovertarget"]).toBe("ds-menu")
			expect(button.attributes["aria-label"]).toBe(dictionary.menuLabel)

			const panel = page.elements.find((element) => element.attributes["id"] === "ds-menu")
			if (panel === undefined) throw new Error("the header has no phone panel")
			expect(panel.attributes["popover"]).toBe("")
			expect(panel.attributes["class"]?.split(/\s+/)).toContain("ds-header-nav")

			// The button sits outside the tools, just before the panel, so Tab and a swipe enter the sheet
			// next, and a desktop still meets the sections before the tools.
			const end = withToken(page, "ds-header-end")
			if (end === undefined) throw new Error("the header has no end column")
			expect(button.ancestors.includes(end)).toBe(false)
			expect(page.elements.indexOf(button)).toBeLessThan(page.elements.indexOf(panel))
			expect(page.elements.indexOf(panel)).toBeLessThan(page.elements.indexOf(end))

			// The sheet lists every page in reading order: Apps, Platform, then Learn. The repository row is not a page.
			const hrefs = elementsByTag(page, "a")
				.filter((element) => element.ancestors.includes(panel))
				.map((element) => element.attributes["href"])
				.filter((href) => href !== STAR_REPOS[0]?.url)
			expect(hrefs).toEqual([
				localizedPath(language, OPENRETIRE_PATH),
				localizedPath(language, OPENJOT_PATH),
				localizedPath(language, SYNC_PATH),
				localizedPath(language, PLATFORM_PATH),
				DOCS_PATH,
				blogPathFor(language),
				DATA_PATH,
			])
		})

		it(`carries the repository row inside the panel (${language})`, async () => {
			const page = await pageOf(language)
			const panel = page.elements.find((element) => element.attributes["id"] === "ds-menu")
			const repo = STAR_REPOS[0]
			if (panel === undefined || repo === undefined)
				throw new Error("the header has no phone panel or repository")
			const link = elementsByTag(page, "a").find(
				(element) => element.attributes["href"] === repo.url && element.ancestors.includes(panel),
			)
			if (link === undefined) throw new Error("the phone panel has no repository row")
			expect(link.attributes["aria-label"]).toBeDefined()
		})

		it(`links the one repository in the bar and in the panel, with the same count (${language})`, async () => {
			const page = await pageOf(language)
			const repo = STAR_REPOS[0]
			if (repo === undefined) throw new Error("the Site names no repository")
			const stars = formatStarCount(STAR_SNAPSHOT.stars[repo.repo] ?? 0)
			const links = elementsByTag(page, "a").filter(
				(element) => element.attributes["href"] === repo.url,
			)
			const panel = page.elements.find((element) => element.attributes["id"] === "ds-menu")
			if (panel === undefined) throw new Error("the header has no phone panel")
			// One link for the bar and one for the panel: the CSS shows a single copy at each width.
			expect(links).toHaveLength(2)
			expect(links.map((link) => [textOf(page, link), link.attributes["aria-label"]])).toEqual([
				[`${dictionary.repoLinkLabel} ${stars}`, `${dictionary.repoLinkLabel} ${stars}`],
				[`${dictionary.repoLinkLabel} ${stars}`, `${dictionary.repoLinkLabel} ${stars}`],
			])
			// The panel's copy comes first, inside the sheet the phone opens; the bar's copy is in the tools.
			expect(links[0]?.ancestors.includes(panel)).toBe(true)
			expect(links[1]?.ancestors.includes(panel)).toBe(false)
			const bar = links[1]
			const marks = page.elements.filter(
				(element) => element.tag === "svg" && bar !== undefined && element.ancestors.includes(bar),
			)
			expect(marks.map((mark) => mark.attributes["class"])).toEqual([
				"header-repo-mark",
				"header-repo-out",
			])
			// The GitHub mark twenty's community link draws, so no copy can return to a star menu.
			const drawn = page.elements.find(
				(element) =>
					element.tag === "path" && marks[0] !== undefined && element.ancestors.includes(marks[0]),
			)
			expect(drawn?.attributes["d"]?.startsWith("M6.979")).toBe(true)
		})
	}
})
