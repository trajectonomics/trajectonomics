import { expect, test } from "@playwright/test"
import {
	DESKTOP,
	expectCopyClear,
	type HeroBoxes,
	type HeroViewport,
	heroBoxes,
	VIEWPORTS,
} from "./openjot-hero-boxes"
import { OPENJOT_PAGES, openPage } from "./pages"

/**
 * The OpenJot hero at every viewport the Site names, in both Languages (ADR 0046, amended 2026-12-06).
 * Below 64 rem the first screen shows the copy, the mascot's peek and the frame's top with the whole
 * "Try the app" button; the phone's lower half and the hint under it may sit below the fold, because
 * the owner put a readable demo before a whole one. From 64 rem the whole phone fits the first screen.
 */
// The boxes are final only when the rise and the mascot's climb have played: a still frame measures the layout.
test.use({ reducedMotion: "reduce" })

/** Readable first: the frame is 80 % of the viewport, and the first screen holds its top and button. */
function expectStackedFit(m: HeroBoxes, width: number): void {
	expect(m.phone?.width, "the frame takes 80 % of the viewport").toBeGreaterThanOrEqual(
		Math.min(0.78 * width, 300),
	)
	const firstScreen = [
		{ name: "headline", box: m.headline },
		{ name: "lede", box: m.lede },
		...m.buttons.map((button, index) => ({ name: `action ${index + 1}`, box: button })),
		{ name: "facade button", box: m.label },
	]
	for (const { name, box } of firstScreen) {
		expect(box?.bottom, `the ${name} is inside the first screen`).toBeLessThanOrEqual(m.innerHeight)
	}
	expect(m.phone?.top, "the frame's top follows the actions").toBeGreaterThanOrEqual(
		Math.max(...m.buttons.map((button) => button?.bottom ?? 0)),
	)
}

/** Whole second: the frame is under the header and the mascot's peek, and its bottom clears the fold. */
function expectSideBySideFit(m: HeroBoxes, viewport: HeroViewport): void {
	expect(m.phone?.top, "the frame starts below the header").toBeGreaterThanOrEqual(
		m.header?.bottom ?? Number.POSITIVE_INFINITY,
	)
	expect(
		m.phone?.bottom,
		"the whole frame is inside the first screen, 16 px clear of the fold",
	).toBeLessThanOrEqual(m.innerHeight - 16 + 0.5)
	expect(m.mascots[0]?.top, "the mascot's peek starts below the header").toBeGreaterThanOrEqual(
		m.header?.bottom ?? Number.POSITIVE_INFINITY,
	)
	if (viewport.minFrameWidth === undefined) return
	expect(
		m.phone?.width,
		`the frame is at least ${viewport.minFrameWidth} px wide`,
	).toBeGreaterThanOrEqual(viewport.minFrameWidth)
}

for (const underTest of OPENJOT_PAGES) {
	for (const viewport of VIEWPORTS) {
		const fitted =
			viewport.width < DESKTOP ? "the copy and the facade button fit" : "the whole phone fits"
		test(`${underTest.name} at ${viewport.width} × ${viewport.height}: ${fitted}`, async ({
			page,
		}) => {
			await page.setViewportSize({ width: viewport.width, height: viewport.height })
			await openPage(page, underTest)
			await page.evaluate(() => document.fonts.ready)
			const m = await heroBoxes(page)
			expect(m.headline && m.lede && m.phone && m.header, "the hero is present").toBeTruthy()
			expect(m.buttons, "the one action is present").toHaveLength(1)
			expect(m.label, "the facade button is present").not.toBeNull()
			expect(m.mascots, "the mascot's peek is present").toHaveLength(1)
			expect(m.headline?.top, "the headline starts below the header").toBeGreaterThanOrEqual(
				m.header?.bottom ?? Number.POSITIVE_INFINITY,
			)
			expect(m.scrollWidth, "no horizontal overflow").toBeLessThanOrEqual(m.clientWidth + 1)
			if (viewport.width === 360) {
				expect(m.runs, "two headline runs, each one line at 360 px").toEqual([1, 1])
			}
			if (viewport.width < DESKTOP) expectStackedFit(m, viewport.width)
			else expectSideBySideFit(m, viewport)
			expectCopyClear(m)
		})
	}
}
