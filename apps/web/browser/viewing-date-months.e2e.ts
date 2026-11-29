import { expect, test } from "@playwright/test"
import { openDemo, SCREENSHOTS } from "./demo"
import { openViewing, viewingOptions } from "./viewing-date"

// The viewing menu keeps the named jumps at the top and lists every month below them, with the month on
// screen in sight as soon as the list opens (web ADR 0039).

test("the month menu lists every month and opens with the viewed one in sight", async ({
	page,
}) => {
	for (const width of [360, 1280]) {
		await page.setViewportSize({ width, height: 800 })
		await openDemo(page, "/net-worth/?at=2035-05", { theme: "light" })
		await openViewing(page)
		const options = viewingOptions(page)
		const list = page.locator("#viewing-date-list")
		const current = list.getByRole("option", { name: "May 2035", exact: true })

		await expect(options.first()).toContainText("Today")
		await expect(list.getByText("Months", { exact: true })).toBeVisible()
		await expect(list.getByRole("option", { name: "Jan 2031", exact: true })).toHaveCount(1)
		await expect(current).toHaveCount(1)

		const inList = async () => {
			const row = await current.boundingBox()
			const box = await list.boundingBox()
			return (
				row !== null && box !== null && row.y >= box.y && row.y + row.height <= box.y + box.height
			)
		}
		await expect.poll(inList, { timeout: 5000 }).toBe(true)
		await page.screenshot({
			path: `${SCREENSHOTS}/viewing-date-months-${width}.png`,
			fullPage: false,
		})
	}
})
