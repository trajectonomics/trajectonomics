import { expect, test } from "@playwright/test"
import { openDemo } from "./demo"

// The owner's feedback on the Overview: the big label and the accent dot follow the viewing date, the FI
// date becomes a small flag, and nothing on the chart is a link.

test("the big label sits on the As-of month and follows the slider a year on", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/", { theme: "light" })
	const label = page.locator("[data-focus-answer]")
	await expect(label).toHaveText("Oct 2026")
	const before = (await page.locator("[data-focus-label]").boundingBox())!
	const slider = page.getByRole("slider", { name: "Viewing date" })
	await slider.focus()
	for (let step = 0; step < 12; step++) await page.keyboard.press("ArrowRight")
	await expect(label).toHaveText("Oct 2027")
	await expect(page.locator("[data-focus-label]")).toContainText("in 1 year")
	const after = (await page.locator("[data-focus-label]").boundingBox())!
	expect(after.x, "the label moved right with the viewing dot").toBeGreaterThan(before.x)
	await expect(page).toHaveURL(/[?&]at=2027-10/)
})

test("the stop date is a small flag and the big label is not a link", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/", { theme: "light" })
	await expect(page.locator("[data-focus-stop]")).toContainText("Stop work")
	await openDemo(page, "/?scenario=retire-early", { theme: "light" })
	await expect(page.locator("[data-focus-stop]")).toContainText("Runs out")
	const label = page.locator("[data-focus-answer]")
	expect(await label.evaluate((element) => element.closest("a"))).toBeNull()
	const box = (await label.boundingBox())!
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
	expect(new URL(page.url()).pathname).toBe("/")
})

for (const width of [360, 1280]) {
	test(`the big label stays inside the chart at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 800 })
		await openDemo(page, "/", { theme: "light" })
		const chart = (await page.locator("[data-focus-visual]").boundingBox())!
		const label = (await page.locator("[data-focus-label]").boundingBox())!
		expect(label.x, "the label's left edge").toBeGreaterThanOrEqual(chart.x - 1)
		expect(label.x + label.width, "the label's right edge").toBeLessThanOrEqual(
			chart.x + chart.width + 1,
		)
	})
}
