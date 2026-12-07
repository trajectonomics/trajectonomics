import { expect, test } from "@playwright/test"
import { localizedPath } from "../src/lib/language/languages"
import { homeOf, OPENJOT_PAGES, OPENRETIRE_PAGES, openPage } from "./pages"

/** The English home, whose header carries the repository link and the scroll ground. */
const HOME = homeOf("en")

/** The header's painted background, read after the scroll-driven animation has settled. */
async function groundOf(page: import("@playwright/test").Page): Promise<string> {
	const header = page.locator("header.site-header")
	return header.evaluate((element) => getComputedStyle(element).backgroundColor)
}

/** The bar's logo tile, in whole CSS pixels as the browser lays it out. */
async function logoWidth(page: import("@playwright/test").Page): Promise<number> {
	const box = await page.locator("header.site-header .ds-brand-tile").boundingBox()
	if (box === null) throw new Error("the header has no logo tile")
	return Math.round(box.width)
}

/** How far the page scrolls sideways: zero or less when it fits the viewport. */
async function horizontalOverflow(page: import("@playwright/test").Page): Promise<number> {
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
		const links = panel.locator("a.ds-nav-link")
		await expect(links).toHaveCount(5)
		// A closed sheet keeps its links out of the bar: the menu button is the only way in.
		await expect(links.first()).toBeHidden()
		expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)

		await button.click()
		await expect(panel).toBeVisible()
		for (let index = 0; index < 5; index++) {
			const link = links.nth(index)
			await expect(link).toBeVisible()
			const box = await link.boundingBox()
			expect(box?.height ?? 0, `link ${index + 1} is a 48 px row`).toBeGreaterThanOrEqual(44)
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

	for (const underTest of [...OPENRETIRE_PAGES, ...OPENJOT_PAGES]) {
		const current = localizedPath(underTest.language, underTest.path)
		test(`keeps the ${underTest.name}'s current link marked without a sideways scroll`, async ({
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

test.describe("the header on a 1280 x 800 desktop", () => {
	test.use({ viewport: { width: 1280, height: 800 } })

	test("shows the five links inline, with the 36 px tile and no menu button", async ({ page }) => {
		await openPage(page, HOME)
		await expect(page.locator("header.site-header .ds-menu-button")).toBeHidden()
		expect(await logoWidth(page)).toBe(36)

		const links = page.locator("header.site-header #ds-menu a.ds-nav-link")
		await expect(links).toHaveCount(5)
		for (let index = 0; index < 5; index++) {
			await expect(links.nth(index)).toBeVisible()
		}
		// The sheet's own tools stay shut, because the bar's repository link is already on the row.
		await expect(
			page.locator("header.site-header #ds-menu .ds-header-menu-end a.header-repo"),
		).toBeHidden()
	})
})
