import { expect, test } from "@playwright/test"
import { expectGroundReady, expectHeroTextContrast } from "./hero/contrast"
import { homeOf, openPage, PAGES_UNDER_TEST } from "./pages"
import { VIEWPORTS } from "./viewports"

/** The hero pages: the English product pages, and the Thai home (the Thai build path only redirects). */
const HERO_PAGES = [
	...PAGES_UNDER_TEST.filter(
		(underTest) => underTest.language === "en" && underTest.status === 200,
	),
	homeOf("th"),
]

/** The two motion settings: the deterministic still frame, and the live ground sampled over time. */
const MOTION = { still: "reduce", moving: "no-preference" } as const

test.describe("the hero ground, when the visitor asks for less motion", () => {
	test.use({ reducedMotion: "reduce" })

	for (const underTest of HERO_PAGES) {
		test(`${underTest.name}: draws one frame, or keeps the CSS fallback`, async ({ page }) => {
			await openPage(page, underTest)
			await expectGroundReady(page)
		})
	}
})

test.describe("every text element over the hero's ground", () => {
	for (const [motionName, reducedMotion] of Object.entries(MOTION)) {
		test.describe(`with ${motionName}`, () => {
			test.use({ reducedMotion })

			for (const [viewportName, viewport] of Object.entries(VIEWPORTS)) {
				for (const underTest of HERO_PAGES) {
					test(`${underTest.name} at ${viewportName}: every element clears its ratio`, async ({
						page,
					}) => {
						await expectHeroTextContrast(page, underTest, viewportName, viewport, reducedMotion)
					})
				}
			}
		})
	}
})

test.describe("the hero ground's click swirl, with motion allowed", () => {
	test.use({ reducedMotion: "no-preference" })

	test("a click on the ground swirls without navigating or throwing", async ({ page }) => {
		const errors: string[] = []
		page.on("pageerror", (error) => errors.push(error.message))
		page.on("console", (message) => {
			if (message.type() === "error") errors.push(message.text())
		})
		await openPage(page, homeOf("en"))
		const before = page.url()
		await page.mouse.click(40, 400)
		await page.waitForTimeout(300)
		expect(page.url()).toBe(before)
		expect(errors).toEqual([])
	})

	test("a click on the hero's link still follows it", async ({ page }) => {
		await openPage(page, homeOf("en"))
		await page.locator("a.window-exit[href='#install']").first().click()
		await expect(page).toHaveURL(/#install$/)
	})
})
