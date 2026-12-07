import { expect, type Page } from "@playwright/test"
import { openPage, type PageUnderTest } from "../pages"
import { textBoxes } from "./boxes"
import { glyphsHidden, HIDE_GLYPHS } from "./glyphs"
import { measure } from "./measure"

/**
 * What the hero's copy sits on: the shader frame, its CSS fallback, or the page's own surface when the
 * page has no ground at all (the organisation home, ADR 0048).
 */
export type HeroGround = "shader" | "css" | "surface"

/** Which ground the hero paints; when a shader ground did not draw, the CSS fallback is asserted instead. */
export async function expectGroundReady(page: Page): Promise<HeroGround> {
	const canvas = page.locator("[data-hero-ground]")
	if ((await canvas.count()) === 0) {
		await expect(page.locator(".hero-ground")).toHaveCount(0)
		return "surface"
	}
	await expect(canvas).toHaveCount(1)
	try {
		await expect(canvas).toHaveAttribute("data-ready", "", { timeout: 3000 })
		return "shader"
	} catch {
		const background = await page
			.locator(".hero-ground")
			.evaluate((element) => getComputedStyle(element).backgroundImage)
		expect(background).toContain("linear-gradient")
		return "css"
	}
}

/** Hold the CSS ground's drift at the end of its first run: 7 % across, 4 % up and 10 % larger. */
async function settleDrift(page: Page): Promise<void> {
	await page.evaluate(() => {
		for (const animation of document.getAnimations()) {
			if ((animation as CSSAnimation).animationName !== "hero-ground-drift") continue
			animation.pause()
			animation.currentTime = 24_000
		}
	})
}

const GROUND_NAME: Record<HeroGround, string> = {
	shader: "shader",
	css: "CSS fallback",
	surface: "page surface",
}

/** One sample: wait for the hidden glyphs to reach the screen, then assert every box's ratio. */
async function expectMomentContrast(
	page: Page,
	boxes: Awaited<ReturnType<typeof textBoxes>>,
	where: string,
	ground: HeroGround,
): Promise<void> {
	// The injected style can lose a frame race to the screenshot, so every sample waits for it to
	// reach the screen instead of trusting the style tag's promise.
	await glyphsHidden(page, boxes)
	const png = await page.screenshot()
	const measured = await measure(page, boxes, png)
	for (const result of measured) {
		expect(
			result.ratio,
			`${where}): ${result.label} clears ${result.required}:1 (background luminance ${result.background.toFixed(3)})`,
		).toBeGreaterThanOrEqual(result.required)
	}
	const worst = [...measured].sort((left, right) => left.ratio - right.ratio)[0]
	console.log(
		`${where}, ${GROUND_NAME[ground]}): ${measured.length} elements, worst ${worst?.ratio.toFixed(2)}:1 ${worst?.label}`,
	)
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
	const ground = await expectGroundReady(page)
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
	// The CSS ground's drift takes 24 s one way, so its far end is set, not waited for: it is where
	// the ember sits nearest the copy.
	if (reducedMotion === "no-preference" && ground === "css") moments.push("drift end")
	for (const [index, moment] of moments.entries()) {
		if (moment === "drift end") await settleDrift(page)
		else if (index > 0) await page.waitForTimeout(3000)
		await expectMomentContrast(
			page,
			boxes,
			`${underTest.name} at ${viewportName} (${moment}`,
			ground,
		)
	}
}
