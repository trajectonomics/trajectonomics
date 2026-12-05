import { expect, type Page } from "@playwright/test"
import { openPage, type PageUnderTest } from "../pages"
import { textBoxes } from "./boxes"
import { glyphsHidden, HIDE_GLYPHS } from "./glyphs"
import { measure } from "./measure"

/** Whether the ground painted a shader frame; when it did not, the CSS fallback is asserted instead. */
export async function expectGroundReady(page: Page): Promise<boolean> {
	const canvas = page.locator("[data-hero-ground]")
	await expect(canvas).toHaveCount(1)
	try {
		await expect(canvas).toHaveAttribute("data-ready", "", { timeout: 3000 })
		return true
	} catch {
		const background = await page
			.locator(".hero-ground")
			.evaluate((element) => getComputedStyle(element).backgroundImage)
		expect(background).toContain("linear-gradient")
		return false
	}
}

/** Measure every text element over the ground, in the still frame or at three live moments. */
export async function expectHeroTextContrast(
	page: Page,
	underTest: PageUnderTest,
	viewportName: string,
	viewport: { readonly width: number; readonly height: number },
	reducedMotion: "reduce" | "no-preference",
): Promise<void> {
	await page.setViewportSize(viewport)
	await openPage(page, underTest)
	const shader = await expectGroundReady(page)
	// The rise animation settles within its 240 ms delay and 600 ms run, so the elements' boxes are
	// their final ones before the first sample.
	if (reducedMotion === "no-preference") await page.waitForTimeout(1000)
	const boxes = await textBoxes(page)
	expect(boxes.length, `${underTest.name} has text over the ground`).toBeGreaterThan(0)
	// Keep every surface the text sits on, hide only the glyphs (and their rules, which can name their
	// own colour), so the screenshot is the ground each box covers.
	await page.addStyleTag({ content: HIDE_GLYPHS })
	// The cookie card floats over the hero and is an opaque surface of its own, which axe judges with
	// the rest of the page (ADR 0028): it must not paint into a ground box.
	await page.addStyleTag({ content: ".consent { display: none !important; }" })
	const moments = reducedMotion === "reduce" ? ["still"] : ["1s", "4s", "7s"]
	for (const [index, moment] of moments.entries()) {
		if (index > 0) await page.waitForTimeout(3000)
		// The injected style can lose a frame race to the screenshot, so every sample waits for it to
		// reach the screen instead of trusting the style tag's promise.
		await glyphsHidden(page, boxes)
		const png = await page.screenshot()
		const measured = await measure(page, boxes, png)
		for (const result of measured) {
			expect(
				result.ratio,
				`${underTest.name} at ${viewportName} (${moment}): ${result.label} clears ${result.required}:1 (background luminance ${result.background.toFixed(3)})`,
			).toBeGreaterThanOrEqual(result.required)
		}
		const worst = [...measured].sort((left, right) => left.ratio - right.ratio)[0]
		console.log(
			`${underTest.name} at ${viewportName} (${moment}, ${shader ? "shader" : "CSS fallback"}): ${measured.length} elements, worst ${worst?.ratio.toFixed(2)}:1 ${worst?.label}`,
		)
	}
}
