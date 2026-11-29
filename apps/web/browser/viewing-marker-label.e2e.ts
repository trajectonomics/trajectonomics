import { expect, test } from "@playwright/test"
import { openDemo } from "./demo"
import { measureOverflow } from "./fit"

// The big label now carries the viewing month and figure (the owner's feedback), and it is placed beside the dot
// by the same scan as before. It stays inside the page at every month and width; the exact figure lives in the
// slider's hover title and aria-valuetext.
const CASES = ["/?at=2024-11", "/", "/?at=2053-12"]

test("the big label stays inside the page at every month and width", async ({ page }) => {
	for (const width of [360, 1280]) {
		await page.setViewportSize({ width, height: 800 })
		for (const path of CASES) {
			await openDemo(page, path, { theme: "light" })
			const name = `${width}px ${path}`
			const { scrollWidth, innerWidth } = await measureOverflow(page, true)
			expect(scrollWidth, `${name}: the page's scroll width`).toBeLessThanOrEqual(innerWidth)
			const box = (await page.locator("[data-focus-label]").boundingBox())!
			expect(box.x, `${name}: the label's left edge`).toBeGreaterThanOrEqual(-0.5)
			expect(box.x + box.width, `${name}: the label's right edge`).toBeLessThanOrEqual(width + 0.5)
		}
	}
})

test("the slider carries the exact figure as its hover title", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/", { theme: "light" })
	const slider = page.getByRole("slider", { name: "Viewing date" })
	expect(await slider.getAttribute("title")).toMatch(/net worth [\d,]+\.\d{2} THB$/)
	expect(await slider.getAttribute("aria-valuetext")).toMatch(/net worth [\d,]+\.\d{2} THB$/)
	expect(await page.locator("[data-focus-label]").getAttribute("title")).toBeNull()
})
