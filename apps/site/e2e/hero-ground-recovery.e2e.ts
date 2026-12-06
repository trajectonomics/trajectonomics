import { createHash } from "node:crypto"
import { expect, type Page, test } from "@playwright/test"
import { isSoftwareRenderer, rendererOf, spoofGpu } from "./hero/gpu"
import { homeOf, openPage } from "./pages"

/**
 * What the ground does after a lost context that never comes back (ADR 0044's 2026-12-06 amendment):
 * the page rebuilds it on a fresh canvas, and a software renderer is left on the moving CSS ground
 * rather than a still WebGL frame. The restore on the same canvas is `hero-ground.e2e.ts`'s case.
 */
const HOME = homeOf("en")
const CANVAS = "[data-hero-ground]"
const GROUND = ".hero-ground"

/** The digest of one canvas screenshot, so two frames of the ground compare as bytes. */
async function frameHash(page: Page): Promise<string> {
	const png = await page.locator(CANVAS).screenshot()
	return createHash("sha256").update(png).digest("hex")
}

/** The CSS ground's drift animation, read from the pseudo-element that carries it. */
async function driftName(page: Page): Promise<string> {
	return page
		.locator(GROUND)
		.evaluate((element) => getComputedStyle(element, "::before").animationName)
}

test.describe("a lost GPU context that is never restored", () => {
	test.use({ reducedMotion: "no-preference" })

	test("is rebuilt on a fresh canvas that moves again", async ({ page }) => {
		await spoofGpu(page)
		await openPage(page, HOME)
		const canvas = page.locator(CANVAS)
		await expect(canvas).toHaveAttribute("data-ready", "", { timeout: 3000 })
		// `getExtension` returns null on a lost context, so the extension is captured first.
		const extension = await canvas.evaluateHandle((element) =>
			(element as HTMLCanvasElement).getContext("webgl")?.getExtension("WEBGL_lose_context"),
		)
		expect(await extension.evaluate((value) => Boolean(value))).toBe(true)
		await extension.evaluate((value) => value?.loseContext())
		await expect(canvas).not.toHaveAttribute("data-ready", "")
		// Nothing restores it: after the two-second wait the page puts a fresh canvas in its place.
		await expect(canvas).toHaveAttribute("data-ready", "", { timeout: 4000 })
		const before = await frameHash(page)
		await page.waitForTimeout(1000)
		expect(await frameHash(page), "the rebuilt canvas animates").not.toBe(before)
	})
})

test.describe("a software renderer with motion allowed", () => {
	test.use({ reducedMotion: "no-preference" })

	test("keeps the moving CSS ground instead of a still frame", async ({ page }) => {
		await openPage(page, HOME)
		const renderer = await rendererOf(page)
		test.skip(!isSoftwareRenderer(renderer), `this runner draws on ${renderer || "no WebGL"}`)
		// A ready canvas would defeat the check, so the script gets its full chance to draw first.
		await page.waitForTimeout(1000)
		await expect(page.locator(CANVAS)).not.toHaveAttribute("data-ready", "")
		expect(await driftName(page), "the CSS ground drifts").not.toBe("none")
		await page.setViewportSize({ width: 320, height: 640 })
		const widths = await page.evaluate(() => ({
			scroll: document.documentElement.scrollWidth,
			client: document.documentElement.clientWidth,
		}))
		expect(widths.scroll, "the drift causes no horizontal scroll").toBeLessThanOrEqual(
			widths.client,
		)
	})
})

test.describe("with reduced motion", () => {
	test.use({ reducedMotion: "reduce" })

	test("holds one still frame and no drift", async ({ page }) => {
		await openPage(page, HOME)
		await expect(page.locator(CANVAS)).toHaveAttribute("data-ready", "", { timeout: 3000 })
		expect(await driftName(page), "the CSS ground holds still").toBe("none")
	})
})
