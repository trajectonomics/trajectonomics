import { expect, type Page, test } from "@playwright/test"
import { localizedPath } from "../src/lib/language/languages"
import { homeOf, OPENJOT_PAGES, OPENRETIRE_PAGES, openPage } from "./pages"

/** The English home, whose header has the Apps and Learn groups and the Platform link. */
const HOME = homeOf("en")

/** How far the page scrolls sideways: zero or less when it fits the viewport. */
async function horizontalOverflow(page: Page): Promise<number> {
	return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
}

test.describe("the Apps group on a 360 x 780 phone", () => {
	test.use({ viewport: { width: 360, height: 780 } })

	test("opens in the sheet, and its pages are full-width rows in the sheet", async ({ page }) => {
		await openPage(page, HOME)
		await page.locator("header.site-header .ds-menu-button").click()
		const apps = page.locator("header.site-header #ds-menu > .header-menu-group").first()
		await apps.locator("summary").click()
		const pages = apps.locator("a.header-menu-link")
		await expect(pages).toHaveCount(3)
		for (let index = 0; index < 3; index++) {
			await expect(pages.nth(index)).toBeVisible()
			const box = await pages.nth(index).boundingBox()
			expect(box?.height ?? 0, `page ${index + 1} is a 48 px row`).toBeGreaterThanOrEqual(44)
		}
		expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
	})

	test("Escape closes the open group, keeps the sheet open and returns focus to the group", async ({
		page,
	}) => {
		await openPage(page, HOME)
		await page.locator("header.site-header .ds-menu-button").click()
		const apps = page.locator("header.site-header #ds-menu > .header-menu-group").first()
		await apps.locator("summary").click()
		await apps.locator("a.header-menu-link").first().focus()
		await page.keyboard.press("Escape")
		await expect(apps).not.toHaveAttribute("open", "")
		await expect(page.locator("header.site-header #ds-menu")).toBeVisible()
		await expect(apps.locator("summary")).toBeFocused()
	})

	for (const underTest of [...OPENRETIRE_PAGES, ...OPENJOT_PAGES]) {
		const current = localizedPath(underTest.language, underTest.path)
		test(`marks the ${underTest.name}'s item in the Apps group without a sideways scroll`, async ({
			page,
		}) => {
			await openPage(page, underTest)
			expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
			await expect(page.locator(`header.site-header a[href='${current}']`)).toHaveAttribute(
				"aria-current",
				"page",
			)
		})
	}
})

test.describe("the Apps group on a 1280 x 800 desktop", () => {
	test.use({ viewport: { width: 1280, height: 800 } })

	test("opens its panel under its summary, aligned to the summary's start edge", async ({
		page,
	}) => {
		await openPage(page, HOME)
		const apps = page.locator("header.site-header #ds-menu > .header-menu-group").first()
		await apps.locator("summary").click()
		const summary = await apps.locator("summary").boundingBox()
		const panel = await apps.locator(".header-menu-panel").boundingBox()
		if (summary === null || panel === null) throw new Error("the Apps group has no box")
		expect(Math.abs(panel.x - summary.x)).toBeLessThan(1)
		expect(panel.y).toBeGreaterThan(summary.y + summary.height)
	})

	test("underlines the current page's item in the open group", async ({ page }) => {
		const underTest = OPENJOT_PAGES[0]
		if (underTest === undefined) throw new Error("the Site has no OpenJot page")
		await openPage(page, underTest)
		const apps = page.locator("header.site-header #ds-menu > .header-menu-group").first()
		await apps.locator("summary").click()
		const name = apps.locator('a[aria-current="page"] .header-menu-name')
		await expect(name).toHaveCSS("text-decoration-line", "underline")
	})
})

test.describe("the Apps group on a 320 x 640 phone", () => {
	test.use({ viewport: { width: 320, height: 640 } })

	test("opens in the sheet without a sideways scroll", async ({ page }) => {
		await openPage(page, HOME)
		await page.locator("header.site-header .ds-menu-button").click()
		await page
			.locator("header.site-header #ds-menu > .header-menu-group")
			.first()
			.locator("summary")
			.click()
		expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
	})
})
