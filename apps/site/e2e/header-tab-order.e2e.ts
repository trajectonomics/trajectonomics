import { expect, type Page, test } from "@playwright/test"
import { homeOf, openPage } from "./pages"

const HOME = homeOf("en")

/** What the focused element is in the header's terms. The Language menu is checked first, because its summary wears the section link's class. */
async function focusedStop(page: Page): Promise<string> {
	return page.evaluate(() => {
		const active = document.activeElement
		if (active === null) return "none"
		if (active.closest("[data-header-menu]")) return "language"
		if (active.closest(".ds-brand")) return "tile"
		if (active.closest(".ds-nav-link")) return "section"
		if (active.closest(".header-repo")) return "repository"
		return active.tagName.toLowerCase()
	})
}

test.describe("the header's tab order on a 1280 x 800 desktop", () => {
	test.use({ viewport: { width: 1280, height: 800 } })

	// The phone's menu button sits before the centre in the markup; it is hidden here, so a desktop
	// still meets the tile, the sections and then the tools, as the bar reads.
	test("tabs through the tile, the five sections and then the tools", async ({ page }) => {
		await openPage(page, HOME)
		const stops: string[] = []
		for (let index = 0; index < 8; index++) {
			await page.keyboard.press("Tab")
			stops.push(await focusedStop(page))
		}
		expect(stops).toEqual([
			"tile",
			"section",
			"section",
			"section",
			"section",
			"section",
			"repository",
			"language",
		])
	})
})
