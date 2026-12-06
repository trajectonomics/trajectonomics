import { expect, type Page, test } from "@playwright/test"
import { spoofGpu } from "./hero/gpu"
import { homeOf, openPage } from "./pages"

/**
 * The limits on rebuilding a lost hero context (ADR 0044's 2026-12-06 amendment): at most three fresh
 * canvases per page load, and none while the page is hidden. `hero-ground-recovery.e2e.ts` covers
 * the rebuild itself.
 */
const CANVAS = "[data-hero-ground]"

/** Lose the current canvas's context; the extension is read first, as a lost context has none. */
async function loseCurrent(page: Page): Promise<void> {
	await page.locator(CANVAS).evaluate((element) => {
		const gl = (element as HTMLCanvasElement).getContext("webgl")
		gl?.getExtension("WEBGL_lose_context")?.loseContext()
	})
}

/** Make the document report itself hidden or visible, and tell the page it changed. */
async function setVisibility(page: Page, state: "hidden" | "visible"): Promise<void> {
	await page.evaluate((value) => {
		Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value })
		document.dispatchEvent(new Event("visibilitychange"))
	}, state)
}

test.describe("rebuilding a lost hero context", () => {
	test.use({ reducedMotion: "no-preference" })

	test("stops after three fresh canvases and leaves the CSS ground", async ({ page }) => {
		await spoofGpu(page)
		await openPage(page, homeOf("en"))
		const canvas = page.locator(CANVAS)
		await expect(canvas).toHaveAttribute("data-ready", "", { timeout: 3000 })
		for (let rebuild = 1; rebuild <= 3; rebuild++) {
			await loseCurrent(page)
			await expect(canvas, `rebuild ${rebuild} draws again`).toHaveAttribute("data-ready", "", {
				timeout: 4000,
			})
		}
		await loseCurrent(page)
		await page.waitForTimeout(3000)
		await expect(canvas, "a fourth loss is left to the CSS ground").not.toHaveAttribute(
			"data-ready",
			"",
		)
	})

	test("waits for a hidden page to be seen before it rebuilds", async ({ page }) => {
		await spoofGpu(page)
		await openPage(page, homeOf("en"))
		const canvas = page.locator(CANVAS)
		await expect(canvas).toHaveAttribute("data-ready", "", { timeout: 3000 })
		await setVisibility(page, "hidden")
		await loseCurrent(page)
		await page.waitForTimeout(3000)
		await expect(canvas, "no rebuild while hidden").not.toHaveAttribute("data-ready", "")
		await setVisibility(page, "visible")
		await expect(canvas, "the rebuild runs once the page is seen").toHaveAttribute(
			"data-ready",
			"",
			{
				timeout: 2000,
			},
		)
	})
})
