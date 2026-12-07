import { expect, test } from "@playwright/test"
import { localizedPath } from "../src/lib/language/languages"
import { OPENJOT_PATH, OPENRETIRE_PATH } from "../src/lib/site"
import { openPage, orgHomeOf } from "./pages"

/** The two widths the organisation home is judged at: the phone and the desktop. */
const VIEWPORTS = [
	{ name: "phone", width: 360, height: 800 },
	{ name: "desktop", width: 1280, height: 800 },
] as const

for (const viewport of VIEWPORTS) {
	for (const language of ["en", "th"] as const) {
		test(`the organisation home shows its goal and every section at ${viewport.name} (${language})`, async ({
			page,
		}) => {
			await page.setViewportSize({ width: viewport.width, height: viewport.height })
			await openPage(page, orgHomeOf(language))
			await expect(page.locator("h1")).toBeVisible()
			for (const section of ["[data-org-products]", "[data-org-build]", "[data-org-open]"]) {
				await page.locator(section).scrollIntoViewIfNeeded()
				await expect(page.locator(section)).toBeVisible()
			}
			const overflow = await page.evaluate(() => ({
				client: document.documentElement.clientWidth,
				document: document.documentElement.scrollWidth,
			}))
			expect(overflow.document).toBeLessThanOrEqual(overflow.client)
		})

		test(`both product cards lead to their own pages at ${viewport.name} (${language})`, async ({
			page,
		}) => {
			await page.setViewportSize({ width: viewport.width, height: viewport.height })
			await openPage(page, orgHomeOf(language))
			const openRetire = page.locator(
				`[data-product="openretire"] a[href="${localizedPath(language, OPENRETIRE_PATH)}"]`,
			)
			await openRetire.scrollIntoViewIfNeeded()
			await expect(openRetire).toBeVisible()
			await openRetire.click()
			await expect(page).toHaveURL(new RegExp(`${localizedPath(language, OPENRETIRE_PATH)}$`))

			await openPage(page, orgHomeOf(language))
			const openJot = page.locator(
				`[data-product="openjot"] a[href="${localizedPath(language, OPENJOT_PATH)}"]`,
			)
			await openJot.scrollIntoViewIfNeeded()
			await expect(openJot).toBeVisible()
			await openJot.click()
			await expect(page).toHaveURL(new RegExp(`${localizedPath(language, OPENJOT_PATH)}$`))
		})
	}
}

for (const language of ["en", "th"] as const) {
	test(`the hero shows the Dashboard poster and the OpenJot phone, and the product cards carry no picture (${language})`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 800 })
		await openPage(page, orgHomeOf(language))
		await expect(page.locator("[data-hero] [data-live] .live-poster")).toBeVisible()
		await expect(page.locator("[data-hero] [data-phone]")).toBeVisible()
		await expect(page.locator("[data-org-products] img")).toHaveCount(0)
	})
}
