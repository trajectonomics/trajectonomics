import { expect, test } from "@playwright/test"
import { homeOf, openPage } from "./pages"

// The hero's load-in and the mascot's climb settle at once, so the boxes are the ones a visitor
// ends on rather than a mid-animation frame (ADR 0019, ADR 0046).
test.use({ reducedMotion: "reduce" })

/**
 * The first screen the hero must fit, in CSS pixels: two phones, a tablet and two desktops (ADR 0046).
 * The cookie card floats over the page and is another change's to slim, so it is ignored here.
 */
const SCREENS = [
	{ name: "phone 360x780", width: 360, height: 780 },
	{ name: "phone 390x844", width: 390, height: 844 },
	{ name: "tablet 768x1024", width: 768, height: 1024 },
	{ name: "laptop 1024x768", width: 1024, height: 768 },
	{ name: "desktop 1280x800", width: 1280, height: 800 },
	{ name: "desktop 1440x900", width: 1440, height: 900 },
] as const

/** Whether two rectangles overlap, with a 1 px tolerance for a border that touches. */
function overlaps(
	left: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
	right: {
		readonly x: number
		readonly y: number
		readonly width: number
		readonly height: number
	},
): boolean {
	const overlapX = Math.min(left.x + left.width, right.x + right.width) - Math.max(left.x, right.x)
	const overlapY =
		Math.min(left.y + left.height, right.y + right.height) - Math.max(left.y, right.y)
	return overlapX > 1 && overlapY > 1
}

for (const language of ["en", "th"] as const) {
	const home = homeOf(language)

	for (const screen of SCREENS) {
		test(`the ${home.name} hero fits the first screen at ${screen.name}`, async ({ page }) => {
			await page.setViewportSize({ width: screen.width, height: screen.height })
			await openPage(page, home)
			const measured = await page.evaluate(() => {
				const rect = (element: Element | null) => {
					if (element === null) return null
					const box = element.getBoundingClientRect()
					return { x: box.x, y: box.y, width: box.width, height: box.height, bottom: box.bottom }
				}
				const header = rect(document.querySelector("header"))
				const h1 = rect(document.querySelector("h1"))
				const subline = rect(document.querySelector("h1 + p"))
				const action = rect(document.querySelector("[data-desktop-coming-soon]"))
				const mascot = rect(document.querySelector(".mascot-peek img"))
				const demo = rect(document.querySelector("#demo"))
				const window = rect(document.querySelector("[data-live]"))
				const spans = [...document.querySelectorAll("h1 span")].map(
					(span) => span.getClientRects().length,
				)
				return {
					header,
					h1,
					subline,
					action,
					mascot,
					demo,
					window,
					spans,
					viewport: { width: innerWidth, height: innerHeight },
					scrollWidth: document.documentElement.scrollWidth,
					clientWidth: document.documentElement.clientWidth,
				}
			})
			const { header, h1, subline, action, mascot, demo, viewport } = measured
			if (
				header === null ||
				h1 === null ||
				subline === null ||
				action === null ||
				mascot === null ||
				demo === null
			) {
				throw new Error("the hero lost the header, its copy, the mascot or the window")
			}
			expect(h1.y, "the headline starts below the fixed header").toBeGreaterThanOrEqual(
				header.bottom,
			)
			expect(
				mascot.y,
				"the mascot peeks from below the header, never into it",
			).toBeGreaterThanOrEqual(header.bottom)
			expect(demo.bottom, "the whole #demo window is inside the first screen").toBeLessThanOrEqual(
				viewport.height,
			)
			expect(measured.window?.bottom ?? 0).toBeLessThanOrEqual(viewport.height)
			for (const [name, box] of [
				["headline", h1],
				["subline", subline],
				["download status", action],
			] as const) {
				expect(overlaps(box, mascot), `the ${name} does not overlap the mascot`).toBe(false)
				expect(overlaps(box, demo), `the ${name} does not overlap the window`).toBe(false)
			}
			expect(measured.scrollWidth, "the page does not scroll sideways").toBeLessThanOrEqual(
				measured.clientWidth,
			)
			expect(measured.spans, "each headline span stays on one line").toEqual(
				measured.spans.map(() => 1),
			)
		})
	}
}
