import { expect, type Page, test } from "@playwright/test"
import { homeOf, openPage } from "./pages"

const HOME = homeOf("en")

/**
 * What the focused element is in the header's terms: the tile, a group (Apps or Learn), a section link
 * (Platform), the repository, or the Language menu. A group's pages carry no `lang`, and the Language
 * menu's links do, so the two disclosures are told apart.
 */
async function focusedStop(page: Page): Promise<string> {
	return page.evaluate(() => {
		const active = document.activeElement
		if (active === null) return "none"
		const menu = active.closest("[data-header-menu]")
		if (menu !== null) return menu.querySelector("a[lang]") === null ? "group" : "language"
		const stops: readonly (readonly [string, string])[] = [
			[".ds-brand", "tile"],
			[".ds-nav-link", "section"],
			[".header-repo", "repository"],
		]
		return (
			stops.find(([selector]) => active.closest(selector) !== null)?.[1] ??
			active.tagName.toLowerCase()
		)
	})
}

test.describe("the header's tab order on a 1280 x 800 desktop", () => {
	test.use({ viewport: { width: 1280, height: 800 } })

	// The phone's menu button sits before the centre in the markup; it is hidden here, so a desktop
	// still meets the tile, the groups and Platform, then the tools, as the bar reads. A closed group
	// keeps its pages out of the tab order, so each group is one stop.
	test("tabs through the tile, Apps, Platform, Learn, the repository and then the Language menu", async ({
		page,
	}) => {
		await openPage(page, HOME)
		const stops: string[] = []
		for (let index = 0; index < 6; index++) {
			await page.keyboard.press("Tab")
			stops.push(await focusedStop(page))
		}
		expect(stops).toEqual(["tile", "group", "section", "group", "repository", "language"])
	})
})
