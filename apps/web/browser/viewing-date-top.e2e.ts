import { expect, test } from "@playwright/test"
import { openDemo } from "./demo"

// The viewing-date menu opens at the top of its list, never scrolled to the month on screen
// (web ADR 0039, 2026-12-01).

test("the menu opens at the top with Today in view, and again after it closes", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/net-worth/?at=2039-03", { theme: "light" })
	const input = page.locator("#viewing-date-input")
	const list = page.locator("#viewing-date-list")
	const today = list.getByRole("option", { name: "Today" })

	for (const opening of [1, 2]) {
		await input.click()
		await expect(list, `opening ${opening} shows the list`).toBeVisible()
		await expect(list, `opening ${opening} starts at the top`).toHaveJSProperty("scrollTop", 0)
		const row = await today.boundingBox()
		const box = await list.boundingBox()
		expect(
			row !== null && box !== null && row.y >= box.y && row.y + row.height <= box.y + box.height,
			`opening ${opening} shows Today without scrolling`,
		).toBe(true)
		await page.keyboard.press("Escape")
		await expect(list).toHaveCount(0)
	}
})
