import { expect, test } from "@playwright/test"
import { openDemo, SCREENSHOTS, THEMES } from "./demo"
import { measureOverflow } from "./fit"
import { waterfallLabelProblems } from "./waterfall-labels"

// The Tax page's walk is a waterfall (ADR 0040): the same rules as Cash flow's, at a phone and a desktop in both themes.
for (const width of [360, 1280]) {
	for (const theme of THEMES) {
		test(`the tax walk is a waterfall with fitting labels at ${width}px in ${theme}`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: 800 })
			await openDemo(page, "/tax/", { theme })

			const walk = page.locator('section[aria-labelledby="tax-walk-title"] [data-waterfall]')
			await expect(walk).toBeVisible()
			await expect(walk.locator('[data-waterfall-column="total"]')).toHaveCount(2)
			await expect(walk.locator('[data-waterfall-column="step"]')).toHaveCount(2)
			await expect(walk.locator('[data-waterfall-column="result"]')).toHaveCount(1)
			await page.screenshot({
				path: `${SCREENSHOTS}/screen/${width}/${theme}/tax-walk.png`,
				fullPage: true,
			})
			await walk.screenshot({ path: `${SCREENSHOTS}/tax-walk-${width}-${theme}.png` })

			const name = `${width}px in ${theme}`
			expect(await waterfallLabelProblems(page), name).toEqual([])
			const fit = await measureOverflow(page, true)
			expect(fit.tables, `tables outside a scroll box at ${name}`).toEqual([])
			expect(fit.scrollWidth, `the page's scroll width at ${name}`).toBeLessThanOrEqual(
				fit.innerWidth,
			)
		})
	}
}
