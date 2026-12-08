import { expect, type Page, test } from "@playwright/test"
import { openPage, PLATFORM_PAGES } from "./pages"

/**
 * The Platform cards (the Platform hero's picture, ADR 0051), in both Languages: at each width from a phone to a
 * desktop, three app cards are drawn and no element in a card reaches past the card's right edge.
 */

/** The widths the Platform cards are drawn at: a phone, a tablet, the two-column breakpoint and the desktops. */
const PLATFORM_CARD_WIDTHS = [360, 390, 768, 900, 1024, 1280, 1440] as const

/** The app cards, and every element drawn more than one pixel past its card's right edge. */
async function measurePlatformCards(page: Page): Promise<{ cards: number; escapes: string[] }> {
	return page.evaluate(() => {
		const cards = [...document.querySelectorAll("[data-platform-apps] > li")]
		const escapes: string[] = []
		for (const card of cards) {
			const cardRight = card.getBoundingClientRect().right
			for (const element of card.querySelectorAll("*")) {
				const overhang = element.getBoundingClientRect().right - cardRight
				if (overhang > 1) {
					const name = `${element.tagName.toLowerCase()}.${element.getAttribute("class") ?? ""}`
					escapes.push(
						`${card.getAttribute("data-app")} ${name} ends ${Math.round(overhang)}px past its card`,
					)
				}
			}
		}
		return { cards: cards.length, escapes }
	})
}

test.describe("the Platform cards keep their content inside each card", () => {
	for (const underTest of PLATFORM_PAGES) {
		test.describe(underTest.name, () => {
			for (const width of PLATFORM_CARD_WIDTHS) {
				test(`at ${width} px`, async ({ page }) => {
					await page.setViewportSize({ width, height: 800 })
					await openPage(page, underTest)
					const { cards, escapes } = await measurePlatformCards(page)
					expect(cards, "the three app cards are drawn").toBe(3)
					expect(escapes, "nothing is drawn past its card's edge").toEqual([])
				})
			}
		})
	}
})
