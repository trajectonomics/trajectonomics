import { expect, test } from "@playwright/test"
import { expectGroundReady, expectHeroTextContrast } from "./hero/contrast"
import { spoofGpu } from "./hero/gpu"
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

/**
 * The viewports only this check judges, in CSS pixels. They stay local because `VIEWPORTS` names the
 * committed visual baselines (`e2e/visual.e2e.ts` maps it to the snapshot names), and a third key
 * there would ask for a baseline no one committed. The still frame is enough for them: it is the same
 * picture on every sample, so the moving pass stays at the phone and the desktop. 320 and 360 are the
 * phones the phone scrim must hold on, 640 and 768 the landscape widths with the extra copy band, and
 * 1024 the width just above it.
 */
const EXTRA_VIEWPORTS = {
	tinyPhone: { width: 320, height: 640 },
	narrowPhone: { width: 360, height: 800 },
	widePhone: { width: 639, height: 900 },
	smallTablet: { width: 640, height: 960 },
	tablet: { width: 768, height: 1024 },
	laptop: { width: 1024, height: 768 },
} as const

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
		// The extra frames are the still one only, so a run stays as fast as its contrast pass.
		const viewports = reducedMotion === "reduce" ? { ...VIEWPORTS, ...EXTRA_VIEWPORTS } : VIEWPORTS
		test.describe(`with ${motionName}`, () => {
			test.use({ reducedMotion })

			for (const [viewportName, viewport] of Object.entries(viewports)) {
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

	test("a click below the top band neither navigates nor throws", async ({ page }) => {
		const errors: string[] = []
		page.on("pageerror", (error) => errors.push(error.message))
		page.on("console", (message) => {
			if (message.type() === "error") errors.push(message.text())
		})
		// A phone on a tall product hero: the shader frames the first `min(r.y, r.x * 1.6)` = 624 px
		// and fades its portrait branch out below that, so this click at document y = 750 is well
		// under the band. It lands on the ground beside the live window, not on the window, which
		// keeps its own click. The swirl must still land where it was clicked, not up in the band.
		await page.setViewportSize({ width: 390, height: 844 })
		await openPage(page, homeOf("en"))
		await page.evaluate(() => window.scrollTo(0, 300))
		await page.waitForTimeout(200)
		const ground = await page.evaluate(() => {
			const target = document.elementFromPoint(8, 450)
			return (
				target !== null &&
				target.closest("[data-hero]") !== null &&
				target.closest(
					"a, button, summary, code, input, textarea, select, label, [data-live], [data-phone], [data-desktop-coming-soon]",
				) === null
			)
		})
		expect(ground, "the click lands on the ground, not on a control").toBe(true)
		const before = page.url()
		await page.mouse.click(8, 450)
		await page.waitForTimeout(300)
		expect(page.url()).toBe(before)
		expect(errors).toEqual([])
	})

	test("a click on the hero's link still follows it", async ({ page }) => {
		await openPage(page, homeOf("en"))
		await page.locator("[data-hero] a.live-open").click()
		await expect(page).toHaveURL(/\/demo\/$/)
	})
})

test.describe("the hero ground, when the GPU context is lost", () => {
	test.use({ reducedMotion: "no-preference" })

	test("fades to the CSS ground on a loss and draws again when it is restored", async ({
		page,
	}) => {
		// A software renderer now shows the CSS ground and draws nothing, so the restored canvas is
		// this check's own: it names a GPU to take the animated path.
		await spoofGpu(page)
		await openPage(page, homeOf("en"))
		await expectGroundReady(page)
		const canvas = page.locator("[data-hero-ground]")
		const extension = await canvas.evaluateHandle((element) =>
			(element as HTMLCanvasElement).getContext("webgl")?.getExtension("WEBGL_lose_context"),
		)
		expect(await extension.evaluate((value) => Boolean(value))).toBe(true)
		await extension.evaluate((value) => value?.loseContext())
		await expect(canvas).not.toHaveAttribute("data-ready", "")
		await extension.evaluate((value) => value?.restoreContext())
		await expect(canvas).toHaveAttribute("data-ready", "", { timeout: 3000 })
	})
})
