import { expect, type Page, test } from "@playwright/test"
import { OPENJOT_PAGES, openPage } from "./pages"

/**
 * The OpenJot hero fits the first screen (ADR 0046): the headline, the lede, both actions and the whole
 * phone, at every viewport the Site names, in both Languages. The phone sits below the copy on a phone
 * and a tablet and beside it from 64 rem; the mascot's peek rises over the phone, so it clears the copy.
 */
// The boxes are final only when the rise and the mascot's climb have played: a still frame measures the layout.
test.use({ reducedMotion: "reduce" })

const VIEWPORTS = [
	{ width: 360, height: 740 },
	{ width: 360, height: 780 },
	{ width: 390, height: 844 },
	{ width: 768, height: 1024 },
	{ width: 1280, height: 800 },
	{ width: 1440, height: 900 },
] as const

/** The boxes the check judges, and how many lines each headline run takes. */
async function heroBoxes(page: Page) {
	return page.evaluate(() => {
		const box = (element: Element | null) => {
			if (element === null) return null
			const { left, right, top, bottom } = element.getBoundingClientRect()
			return { left, right, top, bottom }
		}
		const headline = document.querySelector("[data-hero-headline]")
		return {
			header: box(document.querySelector("header")),
			headline: box(headline),
			runs: [...document.querySelectorAll("[data-hero-headline] span")].map((element) =>
				Math.round(
					element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight),
				),
			),
			lede: box(headline?.nextElementSibling ?? null),
			buttons: [...document.querySelectorAll(".openjot-actions a")].map((element) => box(element)),
			phone: box(document.querySelector(".openjot-live-screen")),
			mascots: [...document.querySelectorAll("[data-hero] .mascot-peek")].map((element) =>
				box(element),
			),
			scrollWidth: document.documentElement.scrollWidth,
			clientWidth: document.documentElement.clientWidth,
			innerHeight: window.innerHeight,
		}
	})
}

type Box = NonNullable<Awaited<ReturnType<typeof heroBoxes>>["phone"]>

/** Whether two boxes share any pixel. */
function overlaps(one: Box, other: Box): boolean {
	return (
		one.right > other.left &&
		one.left < other.right &&
		one.bottom > other.top &&
		one.top < other.bottom
	)
}

for (const underTest of OPENJOT_PAGES) {
	for (const viewport of VIEWPORTS) {
		test(`${underTest.name} at ${viewport.width} × ${viewport.height}: the copy and the whole phone fit`, async ({
			page,
		}) => {
			await page.setViewportSize({ width: viewport.width, height: viewport.height })
			await openPage(page, underTest)
			await page.evaluate(() => document.fonts.ready)
			const m = await heroBoxes(page)
			expect(m.headline && m.lede && m.phone && m.header, "the hero is present").toBeTruthy()
			expect(m.buttons, "both actions are present").toHaveLength(2)
			expect(m.mascots, "the mascot's peek is present").toHaveLength(1)
			expect(m.headline?.top, "the headline starts below the header").toBeGreaterThanOrEqual(
				m.header?.bottom ?? Number.POSITIVE_INFINITY,
			)
			expect(m.phone?.bottom, "the whole phone is inside the first screen").toBeLessThanOrEqual(
				m.innerHeight,
			)
			const copy = [m.headline, m.lede, ...m.buttons].filter((box): box is Box => box !== null)
			for (const [index, box] of copy.entries()) {
				for (const other of [m.phone, ...m.mascots]) {
					if (other === null) continue
					expect(overlaps(box, other), `copy box ${index} overlaps the phone or mascot`).toBe(false)
				}
			}
			expect(m.scrollWidth, "no horizontal overflow").toBeLessThanOrEqual(m.clientWidth + 1)
			if (viewport.width === 360) {
				expect(m.runs, "two headline runs, each one line at 360 px").toEqual([1, 1])
			}
		})
	}
}
