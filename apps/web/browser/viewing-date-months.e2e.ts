import { expect, test } from "@playwright/test"
import { openDemo, SCREENSHOTS } from "./demo"
import { openViewing, viewingOptions } from "./viewing-date"

// The viewing menu keeps the named jumps at the top and lists every month below them. It always opens
// at the top of that list, whatever month the page shows (web ADR 0039, 2026-12-01).

test("the month menu lists every month and opens at the top", async ({ page }) => {
	for (const width of [360, 1280]) {
		await page.setViewportSize({ width, height: 800 })
		await openDemo(page, "/net-worth/?at=2035-05", { theme: "light" })
		await openViewing(page)
		const options = viewingOptions(page)
		const list = page.locator("#viewing-date-list")
		const today = list.getByRole("option", { name: "Today" })

		await expect(options.first()).toContainText("Today")
		await expect(list.getByText("Months", { exact: true })).toBeVisible()
		await expect(list.getByRole("option", { name: "Jan 2031", exact: true })).toHaveCount(1)
		await expect(today).toHaveCount(1)
		await expect(list).toHaveJSProperty("scrollTop", 0)

		const row = await today.boundingBox()
		const box = await list.boundingBox()
		expect(
			row !== null && box !== null && row.y >= box.y && row.y + row.height <= box.y + box.height,
			"Today sits inside the list without scrolling",
		).toBe(true)
		await page.screenshot({
			path: `${SCREENSHOTS}/viewing-date-months-${width}.png`,
			fullPage: false,
		})
	}
})
