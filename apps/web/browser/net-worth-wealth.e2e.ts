import { expect, test } from "@playwright/test"
import { openDemo, THEMES } from "./demo"
import { measureOverflow } from "./fit"

// The wealth chart (owner feedback on /net-worth/): it is one picture at every viewing month, with monthly
// history below the As-of and the plan's year-ends above it, and a screen-reader table behind it.

for (const width of [360, 1280]) {
	for (const theme of THEMES) {
		test(`Net worth's wealth chart fits ${width}px in ${theme}`, async ({ page }) => {
			await page.setViewportSize({ width, height: 800 })
			await openDemo(page, "/net-worth/", { theme })
			await expect(page.locator("[data-wealth-caption]")).toBeVisible()
			await expect(page.locator("[data-wealth-caption]")).toHaveText(
				"Months up to today, then the plan's year-ends",
			)
			const rows = page.locator("[data-wealth-table] tbody tr")
			await expect(rows.filter({ hasText: "31 Oct 2026" })).toHaveCount(1)
			await expect(rows.filter({ hasText: "31 Oct 2030" })).toHaveCount(1)
			const fit = await measureOverflow(page, true)
			expect(fit.tables, "tables outside a scroll box").toEqual([])
			expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
		})
	}
}

test("a past month marks its own month-end", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/net-worth/?at=2025-06", { theme: "light" })
	await expect(page.locator("[data-wealth-marker]")).toHaveCount(1)
	await expect(page.getByText("Month ending 30 Jun 2025")).toBeVisible()
})

test("a future month marks the plan year-end it reads", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/net-worth/?at=2030-07", { theme: "light" })
	await expect(page.locator("[data-wealth-marker]")).toHaveCount(1)
	await expect(page.getByText("Plan year ending 31 Oct 2030")).toBeVisible()
})
