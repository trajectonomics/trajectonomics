import { expect, test } from "@playwright/test"
import { homeOf, openPage } from "./pages"

/** The two widths the Features cards are judged at: the phone and the desktop. */
const VIEWPORTS = [
	{ name: "phone", width: 360, height: 800 },
	{ name: "desktop", width: 1280, height: 800 },
] as const

for (const viewport of VIEWPORTS) {
	for (const language of ["en", "th"] as const) {
		test(`the Features screenshots load and fit at ${viewport.name} (${language})`, async ({
			page,
		}) => {
			await page.setViewportSize({ width: viewport.width, height: viewport.height })
			await openPage(page, homeOf(language))
			const shots = page.locator("[data-feature-shot] img")
			await expect(shots).toHaveCount(2)
			for (const shot of await shots.all()) {
				await shot.scrollIntoViewIfNeeded()
				await expect
					.poll(() =>
						shot.evaluate((image) => (image instanceof HTMLImageElement ? image.naturalWidth : 0)),
					)
					.toBeGreaterThan(0)
				expect((await shot.getAttribute("alt"))?.trim()).not.toBe("")
			}
			const overflow = await page.locator(".features").evaluate((section) => ({
				scrollWidth: section.scrollWidth,
				clientWidth: section.clientWidth,
			}))
			expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth)
		})
	}
}
