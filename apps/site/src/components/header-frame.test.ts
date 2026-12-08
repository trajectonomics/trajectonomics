import { describe, expect, it } from "bun:test"
import type { HtmlElement } from "../lib/build/html"
import { elementsByTag } from "../lib/build/html"
import type { Language } from "../lib/language/language"
import { LANGUAGES, languageEntry, localizedPath } from "../lib/language/languages"
import {
	blogPathFor,
	DATA_PATH,
	DOCS_PATH,
	OPENJOT_PATH,
	OPENRETIRE_PATH,
	PLATFORM_PATH,
	SITE_NAME,
	SYNC_PATH,
} from "../lib/site"
import Header from "./Header.astro"
import { renderComponent } from "./testing/render"
import { scanComponent, withAttribute, withClass } from "./testing/scan"

/** The one element carrying a class token, or an error naming the missing column. */
function column(page: ReturnType<typeof scanComponent>, token: string): HtmlElement {
	const [element] = withClass(page, token)
	if (element === undefined) throw new Error(`the header is missing ${token}`)
	return element
}

/** The addresses of the Site's sections, in the order the bar reads them: Apps, Platform, then Learn. */
function sectionHrefs(language: Language): string[] {
	return [
		localizedPath(language, OPENRETIRE_PATH),
		localizedPath(language, OPENJOT_PATH),
		localizedPath(language, SYNC_PATH),
		localizedPath(language, PLATFORM_PATH),
		DOCS_PATH,
		blogPathFor(language),
		DATA_PATH,
	]
}

describe("the Site's header on the shared three-column frame", () => {
	for (const { language } of LANGUAGES) {
		const dictionary = languageEntry(language).dictionary

		it(`puts the tile alone at the start and the groups and Platform in the centre (${language})`, async () => {
			const page = scanComponent(
				await renderComponent(Header, {
					language,
					dictionary,
					markCurrent: true,
					address: "/",
				}),
			)
			const start = column(page, "ds-header-start")
			const centre = column(page, "ds-header-nav")
			const end = column(page, "ds-header-end")

			// The Site has no marker: its start column is the tile alone, named by its link.
			expect(withClass(page, "ds-marker")).toHaveLength(0)
			const brand = withAttribute(page, "href", localizedPath(language, "/"))[0]
			expect(brand?.attributes["aria-label"]).toBe(SITE_NAME)
			expect(brand?.ancestors.includes(start)).toBe(true)

			const links = elementsByTag(page, "a").filter((anchor) =>
				sectionHrefs(language).includes(anchor.attributes["href"] ?? ""),
			)
			expect(links.map((link) => link.attributes["href"])).toEqual(sectionHrefs(language))
			for (const link of links) {
				expect(link.ancestors.includes(centre), `${link.attributes["href"]} is in the centre`).toBe(
					true,
				)
			}

			// The Apps and Learn groups are the centre's; the Language menu is the last disclosure, in the tools.
			const menus = withAttribute(page, "data-header-menu")
			expect(menus).toHaveLength(3)
			const [appsMenu, learnMenu, languageMenu] = menus
			if (appsMenu === undefined || learnMenu === undefined || languageMenu === undefined) {
				throw new Error("the bar is missing a disclosure")
			}
			expect(appsMenu.ancestors.includes(centre)).toBe(true)
			expect(learnMenu.ancestors.includes(centre)).toBe(true)
			expect(languageMenu.ancestors.includes(end)).toBe(true)
			// One script binds every disclosure present when it runs, which is where the Language menu sits.
			expect(page.elements.indexOf(learnMenu)).toBeLessThan(page.elements.indexOf(languageMenu))

			// The repository link and the Language menu are the tools at the end; the repository also
			// waits in the phone sheet, behind the menu button that sits just before the centre.
			const repos = withClass(page, "header-repo")
			expect(repos).toHaveLength(2)
			expect(repos.some((link) => link.ancestors.includes(end))).toBe(true)
			expect(repos.some((link) => link.ancestors.includes(centre))).toBe(true)
			const button = withClass(page, "ds-menu-button")[0]
			if (button === undefined) throw new Error("the header has no menu button")
			expect(button.ancestors.includes(end)).toBe(false)
			expect(page.elements.indexOf(button)).toBeLessThan(page.elements.indexOf(centre))
			expect(centre.attributes["popover"]).toBe("")
			expect(centre.attributes["id"]).toBe("ds-menu")
		})
	}
})
