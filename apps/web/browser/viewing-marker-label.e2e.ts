import { expect, test } from "@playwright/test"
import { openDemo } from "./demo"
import { measureOverflow } from "./fit"

// The viewing label is anchored to the nearest edge instead of hanging off the chart at either end of the
// range. The rule and the dot keep the true x; only the label moves.
const CASES = ["/?at=2024-11", "/", "/?at=2053-12"]

test("the marker's label stays inside the page at every month and width", async ({ page }) => {
	for (const width of [360, 1280]) {
		await page.setViewportSize({ width, height: 800 })
		for (const path of CASES) {
			await openDemo(page, path, { theme: "light" })
			const name = `${width}px ${path}`
			const { scrollWidth, innerWidth } = await measureOverflow(page, true)
			expect(scrollWidth, `${name}: the page's scroll width`).toBeLessThanOrEqual(innerWidth)
			const box = (await page.locator("[data-viewing-marker-label]").boundingBox())!
			expect(box.x, `${name}: the label's left edge`).toBeGreaterThanOrEqual(-0.5)
			expect(box.x + box.width, `${name}: the label's right edge`).toBeLessThanOrEqual(width + 0.5)
		}
	}
})

test("the label carries the exact figure as its hover title", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/", { theme: "light" })
	const label = page.locator("[data-viewing-marker-label]")
	expect(await label.getAttribute("title")).toMatch(/net worth [\d,]+\.\d{2} THB$/)
	const slider = page.getByRole("slider", { name: "Viewing date" })
	expect(await slider.getAttribute("title")).toBeNull()
	expect(await slider.getAttribute("aria-valuetext")).toMatch(/net worth [\d,]+\.\d{2} THB$/)
})
