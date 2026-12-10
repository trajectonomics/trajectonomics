import { expect, test } from "@playwright/test"
import {
	expectNoSidewaysScroll,
	expectOnFirstScreen,
	expectTwoColumns,
	FIRST_SCREENS,
	TWO_COLUMN_WIDTHS,
} from "./hero-checks"
import { openPage, PAGES_UNDER_TEST } from "./pages"

/**
 * The hero every page takes (ADR 0051), in both Languages: at each first screen the headline, the sub-line and the
 * primary action sit below the fixed header and inside the screen, and no page scrolls sideways; from 56.25 rem the
 * copy and the picture take two columns that do not overlap. The inbound anchors land on the block they name:
 * `#install` on the OpenRetire copy and the OpenJot sign-up section, `#testers` on the OpenJot sign-up, `#demo` on
 * the OpenJot phone. The Platform cards are judged in `page-hero-platform.e2e.ts`.
 */

/** Every page with a hero: each one that answers 200. The miss page has none. */
const HERO_PAGES = PAGES_UNDER_TEST.filter((underTest) => underTest.status === 200)

for (const underTest of HERO_PAGES) {
	test.describe(underTest.name, () => {
		for (const screen of FIRST_SCREENS) {
			test(`keeps the headline, the sub-line and the primary action on the first screen at ${screen.name}`, async ({
				page,
			}) => {
				await page.setViewportSize({ width: screen.width, height: screen.height })
				await openPage(page, underTest)
				await expectOnFirstScreen(page, screen.height)
				await expectNoSidewaysScroll(page)
			})
		}

		test("has no sideways scroll at 320 px", async ({ page }) => {
			await page.setViewportSize({ width: 320, height: 640 })
			await openPage(page, underTest)
			await expectNoSidewaysScroll(page)
		})

		for (const width of TWO_COLUMN_WIDTHS) {
			test(`keeps the copy and the picture in two columns that do not overlap at ${width} px`, async ({
				page,
			}) => {
				await page.setViewportSize({ width, height: 800 })
				await openPage(page, underTest)
				await expectTwoColumns(page)
			})
		}
	})
}

test.describe("the inbound anchors land on their blocks", () => {
	test.use({ viewport: { width: 1280, height: 800 } })

	test("#install on OpenRetire lands on the copy, where the download link is", async ({ page }) => {
		await page.goto("/openretire/#install")
		await expect(page.locator("#install")).toBeInViewport()
		await expect(page.locator("#install a[data-hero-primary]")).toBeVisible()
		await expect(page.locator("#install a[data-hero-primary]")).toHaveAttribute("href", "#download")
	})

	test("#download on OpenRetire lands on the download section", async ({ page }) => {
		await page.goto("/openretire/#download")
		await expect(page.locator("#download")).toBeInViewport()
		await expect(page.locator('#download a[href$="OpenRetire_0.1.0_amd64.deb"]')).toBeVisible()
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
