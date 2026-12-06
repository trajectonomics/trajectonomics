import { expect, test } from "@playwright/test"
import { OPENJOT_PAGES, openPage } from "./pages"

/**
 * The OpenJot hero's demo once it is loaded (ADR 0046, amended 2026-12-06): at the readable phone width
 * the app fills the frame and keeps no sideways scroll of its own.
 */

test.describe("the loaded OpenJot demo", () => {
	test.use({ viewport: { width: 390, height: 844 } })

	test("fills the phone frame with no sideways scroll of its own", async ({ page }) => {
		const english = OPENJOT_PAGES.find((candidate) => candidate.language === "en")
		if (english === undefined) throw new Error("the Site has no English OpenJot page")
		await openPage(page, english)
		await page.locator("[data-phone-start]").click()
		const frame = page.locator("[data-phone-frame]")
		await expect(frame).toBeVisible()
		await frame.evaluate(
			(element) =>
				new Promise<void>((resolve) => {
					const iframe = element as HTMLIFrameElement
					if (iframe.contentDocument?.readyState === "complete") resolve()
					else iframe.addEventListener("load", () => resolve(), { once: true })
				}),
		)
		const screen = await page.locator("[data-phone-viewport]").boundingBox()
		const box = await frame.boundingBox()
		expect(screen && box, "the frame and the screen have boxes").toBeTruthy()
		// The screen keeps a thin inset around the app; the app takes the rest of it.
		expect(box?.width ?? 0).toBeGreaterThanOrEqual((screen?.width ?? 0) - 20)
		expect(box?.height ?? 0).toBeGreaterThanOrEqual((screen?.height ?? 0) - 20)
		const overflow = await frame.evaluate((element) => {
			const root = (element as HTMLIFrameElement).contentDocument?.documentElement
			return root === undefined || root === null ? 0 : root.scrollWidth - root.clientWidth
		})
		expect(overflow, "the app scrolls no sideways inside the frame").toBeLessThanOrEqual(0)
	})
})
