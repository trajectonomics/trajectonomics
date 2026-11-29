import { expect, type Page, test } from "@playwright/test"
import { openDemo, SCREENSHOTS, THEMES } from "./demo"
import { measureOverflow } from "./fit"

// The Tax page's walk is one income bar (ADR 0044): three parts, the tax under the taxable one,
// at a phone and a desktop in both themes, with the exact figures still in the list below it.

const WALK = 'section[aria-labelledby="tax-walk-title"]'
const WIDTHS = [360, 1280] as const

async function fits(page: Page): Promise<void> {
	const fit = await measureOverflow(page, true)
	expect(fit.tables, "tables outside a scroll box").toEqual([])
	expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
}

for (const width of WIDTHS) {
	for (const theme of THEMES) {
		test(`the income bar lays out the walk and its tax at ${width}px in ${theme}`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: 800 })
			await openDemo(page, "/tax/", { theme })

			const bar = page.locator(`${WALK} [data-tax-income-bar]`)
			await expect(bar).toBeVisible()
			await expect(bar.locator("[data-part]")).toHaveCount(3)
			await expect(bar).toContainText("Taxable income")
			await expect(bar).toContainText("Tax")

			const rows = page.locator(`${WALK} dl`).locator(":scope > div")
			await expect(rows).toHaveCount(5)

			await expect(bar.locator("[data-tax-bar]")).toHaveCount(1)
			await bar.scrollIntoViewIfNeeded()
			for (const label of [bar.locator("[data-tax-label]"), bar.getByText("Taxable income")]) {
				const box = await label.boundingBox()
				expect(box, "a label's box").not.toBeNull()
				if (box !== null) {
					expect(box.x, "the label's left edge").toBeGreaterThanOrEqual(-0.5)
					expect(box.y, "the label's top edge").toBeGreaterThanOrEqual(-0.5)
					expect(box.x + box.width, "the label's right edge").toBeLessThanOrEqual(width + 0.5)
					expect(box.y + box.height, "the label's bottom edge").toBeLessThanOrEqual(800.5)
				}
			}

			await page.screenshot({
				path: `${SCREENSHOTS}/tax-income-bar/${width}/${theme}.png`,
				fullPage: true,
			})
			await bar.screenshot({ path: `${SCREENSHOTS}/tax-income-bar-${width}-${theme}.png` })
			await fits(page)
		})
	}
}
