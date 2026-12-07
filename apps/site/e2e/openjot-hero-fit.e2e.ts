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
 * The OpenJot hero at every viewport the Site names, in both Languages (ADR 0046, amended 2026-12-06
 * and 2026-12-07). The tester sign-up is in the copy column, so the first screen holds the headline,
 * the lede, the sign-up's heading and goal, and the form. Below 64 rem the phone follows the form and
 * may sit below the fold. From 64 rem the copy column down to the submit button and the whole phone
 * fit the first screen.
 */
// The boxes are final only when the rise and the mascot's climb have played: a still frame measures the layout.
test.use({ reducedMotion: "reduce" })

/** Readable first: the sign-up is in the first screen, and the phone follows the form. */
function expectStackedFit(m: HeroBoxes, width: number): void {
	expect(
		m.phone?.width,
		"the frame takes 72 % of the viewport, at most 18 rem",
	).toBeGreaterThanOrEqual(Math.min(0.7 * width, 288))
	const firstScreen = [
		{ name: "headline", box: m.headline },
		{ name: "lede", box: m.lede },
		{ name: "sign-up heading", box: m.heading },
		{ name: "goal bar", box: m.progress },
		{ name: "submit button", box: m.submit },
	]
	for (const { name, box } of firstScreen) {
		expect(box?.bottom, `the ${name} is inside the first screen`).toBeLessThanOrEqual(m.innerHeight)
	}
	expect(m.email?.top, "the form follows the goal bar").toBeGreaterThanOrEqual(
		m.progress?.bottom ?? Number.POSITIVE_INFINITY,
	)
	expect(m.phone?.top, "the frame follows the sign-up's button").toBeGreaterThanOrEqual(
		m.submit?.bottom ?? Number.POSITIVE_INFINITY,
	)
}

/** Whole second: the copy and the form sit beside the phone, and the frame's bottom clears the fold. */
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
	expect(
		m.submit?.bottom,
		"the copy column down to the submit button is inside the first screen",
	).toBeLessThanOrEqual(m.innerHeight)
	if (viewport.minFrameWidth === undefined) return
	expect(
		m.phone?.width,
		`the frame is at least ${viewport.minFrameWidth} px wide`,
	).toBeGreaterThanOrEqual(viewport.minFrameWidth)
}

for (const underTest of OPENJOT_PAGES) {
	for (const viewport of VIEWPORTS) {
		const fitted =
			viewport.width < DESKTOP
				? "the copy and the sign-up fit, the phone follows"
				: "the copy column and the whole phone fit"
		test(`${underTest.name} at ${viewport.width} × ${viewport.height}: ${fitted}`, async ({
			page,
		}) => {
			await page.setViewportSize({ width: viewport.width, height: viewport.height })
			await openPage(page, underTest)
			await page.evaluate(() => document.fonts.ready)
			const m = await heroBoxes(page)
			expect(m.headline && m.lede && m.phone && m.header, "the hero is present").toBeTruthy()
			expect(m.heading && m.progress && m.email && m.submit, "the sign-up is present").toBeTruthy()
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
