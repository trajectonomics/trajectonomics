import { expect, test } from "@playwright/test"
import { openJotDictionaryFor } from "../src/lib/language/openjot-dictionary"
import { OPENJOT_PAGES, openPage } from "./pages"

/** The English OpenJot page, whose in-app note these checks read. */
const ENGLISH_OPENJOT = OPENJOT_PAGES[0]
if (ENGLISH_OPENJOT === undefined) throw new Error("the Site has no English OpenJot page")
const DICTIONARY = openJotDictionaryFor("en")

test("the in-app note stays hidden in a normal browser", async ({ page }) => {
	await openPage(page, ENGLISH_OPENJOT)
	await expect(page.locator("[data-inapp-banner]")).toBeHidden()
	await expect(page.locator("[data-inapp-banner]")).toHaveAttribute("hidden")
})

for (const [name, userAgent] of [
	[
		"Instagram",
		"Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 312.0.0.0.123 (iPhone14,5; iOS 17_0; en_US; en; scale=3.00; 1170x2532; 123456789)",
	],
	[
		"LINE",
		"Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Line/13.0.0",
	],
	[
		"Facebook",
		"Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A.230805.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/116.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/420.0.0.30.101;]",
	],
] as const) {
	test.describe(`in ${name}'s in-app browser`, () => {
		test.use({ userAgent })

		test(`the note shows above the header, with both lines`, async ({ page }) => {
			await openPage(page, ENGLISH_OPENJOT)
			const banner = page.locator("[data-inapp-banner]")
			await expect(banner).toBeVisible()
			await expect(banner).not.toHaveAttribute("hidden")
			await expect(banner).toContainText(DICTIONARY.inAppTitle)
			await expect(banner).toContainText(DICTIONARY.inAppText)
			// The banner is the page's first element, before the (fixed) header, and it starts at the top.
			const aboveHeader = await page.evaluate(() => {
				const bannerNode = document.querySelector("[data-inapp-banner]")
				const headerNode = document.querySelector("header")
				if (bannerNode === null || headerNode === null) return false
				return Boolean(
					bannerNode.compareDocumentPosition(headerNode) & Node.DOCUMENT_POSITION_FOLLOWING,
				)
			})
			expect(aboveHeader).toBe(true)
			expect((await banner.boundingBox())?.y ?? Number.NaN).toBe(0)
			// The fixed header joins the flow here, so it starts below the note instead of covering it.
			const boxes = await page.evaluate(() => {
				const note = document.querySelector("[data-inapp-banner]")
				const header = document.querySelector("header")
				const hero = document.querySelector("[data-hero]")
				if (note === null || header === null || hero === null) return null
				return {
					position: getComputedStyle(header).position,
					noteBottom: note.getBoundingClientRect().bottom,
					headerTop: header.getBoundingClientRect().top,
					heroTop: hero.getBoundingClientRect().top,
				}
			})
			expect(boxes?.position).toBe("static")
			expect(boxes?.headerTop ?? 0).toBeGreaterThanOrEqual(boxes?.noteBottom ?? 0)
			expect((boxes?.heroTop ?? 0) > (boxes?.headerTop ?? 0)).toBe(true)
		})
	})
}
