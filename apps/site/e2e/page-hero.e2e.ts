import { expect, type Page, test } from "@playwright/test"
import { openPage, PAGES_UNDER_TEST } from "./pages"

/**
 * The hero every page takes (ADR 0051), in both Languages. At a phone's 360 × 780 and a desktop's
 * 1280 × 800 the headline, the sub-line and the primary action sit on the first screen, and no page
 * scrolls sideways at 320 px. The inbound anchors land on the block they name: `#install` on the
 * OpenRetire copy and the OpenJot sign-up section, `#testers` on the OpenJot sign-up, `#demo` on the
 * OpenJot phone.
 */

/** The two first screens the contract names, in CSS pixels. */
const FIRST_SCREENS = [
	{ name: "360 × 780", width: 360, height: 780 },
	{ name: "1280 × 800", width: 1280, height: 800 },
] as const

/** Every page with a hero: each one that answers 200. The miss page has none. */
const HERO_PAGES = PAGES_UNDER_TEST.filter((underTest) => underTest.status === 200)

/** What the first screen holds, each by the attribute the hero gives it. */
const FIRST_SCREEN_PARTS = [
	{ name: "headline", selector: "[data-hero-headline]" },
	{ name: "sub-line", selector: "[data-hero-lede]" },
	{ name: "primary action", selector: "[data-hero-primary]" },
] as const

async function expectOnFirstScreen(page: Page, height: number): Promise<void> {
	for (const part of FIRST_SCREEN_PARTS) {
		const box = await page.locator(part.selector).first().boundingBox()
		expect(box, `the ${part.name} is drawn`).not.toBeNull()
		if (box === null) continue
		expect(box.y, `the ${part.name} starts below the header`).toBeGreaterThanOrEqual(0)
		expect(box.y + box.height, `the ${part.name} ends inside the first screen`).toBeLessThanOrEqual(
			height,
		)
	}
}

for (const underTest of HERO_PAGES) {
	test.describe(underTest.name, () => {
		for (const screen of FIRST_SCREENS) {
			test(`keeps the headline, the sub-line and the primary action on the first screen at ${screen.name}`, async ({
				page,
			}) => {
				await page.setViewportSize({ width: screen.width, height: screen.height })
				await openPage(page, underTest)
				await expectOnFirstScreen(page, screen.height)
			})
		}

		test("has no sideways scroll at 320 px", async ({ page }) => {
			await page.setViewportSize({ width: 320, height: 640 })
			await openPage(page, underTest)
			const overflow = await page.evaluate(
				() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
			)
			expect(overflow, "the page is no wider than the phone").toBeLessThanOrEqual(0)
		})
	})
}

test.describe("the inbound anchors land on their blocks", () => {
	test.use({ viewport: { width: 1280, height: 800 } })

	test("#install on OpenRetire lands on the copy, where the download status is", async ({
		page,
	}) => {
		await page.goto("/openretire/#install")
		await expect(page.locator("#install")).toBeInViewport()
		await expect(page.locator("#install [data-desktop-coming-soon]")).toBeVisible()
	})

	test("#install on OpenJot lands on the sign-up section", async ({ page }) => {
		await page.goto("/openjot/#install")
		await expect(page.locator("#install")).toBeInViewport()
		await expect(page.locator("#install #testers form")).toBeAttached()
	})

	test("#testers on OpenJot lands on the form the hero's button names", async ({ page }) => {
		await page.goto("/openjot/#testers")
		await expect(page.locator("#testers form")).toBeInViewport()
	})

	test("#demo on OpenJot lands on the phone the hero's second link names", async ({ page }) => {
		await page.goto("/openjot/#demo")
		await expect(page.locator("#demo [data-phone]")).toBeInViewport()
	})
})
