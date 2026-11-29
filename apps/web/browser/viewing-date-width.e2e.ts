import { expect, test } from "@playwright/test"
import { openDemo, SCREENSHOTS, THEMES } from "./demo"
import { measureOverflow } from "./fit"
import { viewingInput } from "./viewing-date"

// The widened tax-year label must not scroll a 360px phone (web ADR 0039).
for (const theme of THEMES) {
	test(`at 360px the tax-year menu fits with no sideways scroll, in the ${theme} theme`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: 360, height: 800 })
		await openDemo(page, "/tax/?at=2030-06", { theme })
		await page.screenshot({
			path: `${SCREENSHOTS}/viewing-date/${theme}/tax-360.png`,
			fullPage: true,
		})
		const fit = await measureOverflow(page, true)
		expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
		expect(fit.tables, "tables outside a scroll box").toEqual([])

		const box = await page.evaluate(() => {
			const menu = document.querySelector("[data-viewing-date]")?.getBoundingClientRect()
			const bar = document.querySelector("header")?.getBoundingClientRect()
			return menu === undefined || bar === undefined
				? null
				: { menuRight: menu.right, barRight: bar.right, width: window.innerWidth }
		})
		expect(box, "the menu in the top bar").not.toBeNull()
		expect(box?.menuRight, "the menu's right edge").toBeLessThanOrEqual((box?.width ?? 0) + 0.5)
		expect(box?.barRight, "the top bar's right edge").toBeLessThanOrEqual((box?.width ?? 0) + 0.5)

		// The longest closed label, "Tax year 2026 · this year", must still fit a 360px phone.
		await openDemo(page, "/tax/", { theme })
		await expect(viewingInput(page)).toHaveValue("Tax year 2026 · this year")
		const asOfFit = await measureOverflow(page, true)
		expect(asOfFit.scrollWidth, "the As-of page's scroll width").toBeLessThanOrEqual(
			asOfFit.innerWidth,
		)
	})
}
