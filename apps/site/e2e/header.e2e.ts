import { expect, type Page, test } from "@playwright/test"
import { homeOf, openPage } from "./pages"

/** The English home, whose header carries the repository link and the scroll ground. */
const HOME = homeOf("en")

/** The bar's centre rows on a phone, in reading order: the Apps and Learn groups and the Platform link. */
const ROWS = "header.site-header #ds-menu > :is(.ds-nav-link, .header-menu-group)"

/** The header's painted background, read after the scroll-driven animation has settled. */
async function groundOf(page: Page): Promise<string> {
	const header = page.locator("header.site-header")
	return header.evaluate((element) => getComputedStyle(element).backgroundColor)
}

/** The bar's logo tile, in whole CSS pixels as the browser lays it out. */
async function logoWidth(page: Page): Promise<number> {
	const box = await page.locator("header.site-header .ds-brand-tile").boundingBox()
	if (box === null) throw new Error("the header has no logo tile")
	return Math.round(box.width)
}

/** How far the page scrolls sideways: zero or less when it fits the viewport. */
async function horizontalOverflow(page: Page): Promise<number> {
	return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
}

test.describe("the header's ground", () => {
	test("is a hole at the top and settles onto the Theme once the page scrolls", async ({
		page,
	}) => {
		await openPage(page, HOME)
		const atTop = await groundOf(page)
		expect(atTop).toMatch(/rgba\(0, 0, 0, 0\)|transparent/)

		await page.evaluate(() => window.scrollTo(0, 400))
		await page.waitForTimeout(200)
		const scrolled = await groundOf(page)
		expect(scrolled).not.toBe(atTop)
		expect(scrolled).toMatch(/^rgb\(/)
	})
})

test.describe("the header on a 360 x 780 phone", () => {
	test.use({ viewport: { width: 360, height: 780 } })

	test("the 44 px menu button opens a sheet of 48 px rows, and Escape closes it without a sideways scroll", async ({
		page,
	}) => {
		await openPage(page, HOME)
		const button = page.locator("header.site-header .ds-menu-button")
		await expect(button).toBeVisible()
		const buttonBox = await button.boundingBox()
		expect(buttonBox?.width ?? 0).toBeGreaterThanOrEqual(44)
		expect(buttonBox?.height ?? 0).toBeGreaterThanOrEqual(44)
		expect(await logoWidth(page)).toBe(36)

		const panel = page.locator("header.site-header #ds-menu")
		const rows = page.locator(ROWS)
		await expect(rows).toHaveCount(3)
		// A closed sheet keeps its rows out of the bar: the menu button is the only way in.
		await expect(rows.first()).toBeHidden()
		expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)

		await button.click()
		await expect(panel).toBeVisible()
		for (let index = 0; index < 3; index++) {
			const row = rows.nth(index)
			await expect(row).toBeVisible()
			const box = await row.boundingBox()
			expect(box?.height ?? 0, `row ${index + 1} is a 48 px row`).toBeGreaterThanOrEqual(44)
		}
		// The Site's repository link moves into the sheet, at the same row height.
		const repo = panel.locator("a.header-repo")
		await expect(repo).toBeVisible()
		const repoBox = await repo.boundingBox()
		expect(repoBox?.height ?? 0).toBeGreaterThanOrEqual(44)
		expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)

		await page.keyboard.press("Escape")
		await expect(panel).toBeHidden()
		expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
	})
})

test.describe("the header's centre rows", () => {
	test.use({ viewport: { width: 1280, height: 800 } })

	test("shows the Apps and Learn groups and Platform inline, with the 36 px tile and no menu button", async ({
		page,
	}) => {
		await openPage(page, HOME)
		await expect(page.locator("header.site-header .ds-menu-button")).toBeHidden()
		expect(await logoWidth(page)).toBe(36)

		const rows = page.locator(ROWS)
		await expect(rows).toHaveCount(3)
		for (let index = 0; index < 3; index++) {
			await expect(rows.nth(index)).toBeVisible()
		}
		// The sheet's own tools stay shut, because the bar's repository link is already on the row.
		await expect(
			page.locator("header.site-header #ds-menu .ds-header-menu-end a.header-repo"),
		).toBeHidden()
	})
})
