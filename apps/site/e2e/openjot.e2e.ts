import { expect, type Page, test } from "@playwright/test"
import { openJotDictionaryFor } from "../src/lib/language/openjot-dictionary"
import { OPENJOT_PAGES, openPage } from "./pages"

/** The English OpenJot page, which every check here reads. */
const ENGLISH_OPENJOT = OPENJOT_PAGES[0]
if (ENGLISH_OPENJOT === undefined) throw new Error("the Site has no English OpenJot page")
const DICTIONARY = openJotDictionaryFor("en")

/** One tour panel, by the tab it belongs to. */
function panel(page: Page, shot: number) {
	return page.locator(`.openjot-tour-panel[data-shot="${shot}"]`)
}

test("the tour swaps its screenshot when a tab is chosen", async ({ page }) => {
	await openPage(page, ENGLISH_OPENJOT)
	await expect(panel(page, 1)).toHaveCSS("opacity", "1")
	await page.locator(".openjot-tour-tab").nth(1).click()
	await expect(panel(page, 2)).toHaveCSS("opacity", "1")
	await expect(panel(page, 1)).toHaveCSS("opacity", "0")
	await expect(panel(page, 2).locator("img")).toHaveAttribute("src", "/openjot/summary.webp")
	await expect(panel(page, 2).locator("figcaption")).toHaveText(DICTIONARY.screenCaptions[1] ?? "")
})

test("each tour tab is described by its own caption, for a screen reader", async ({ page }) => {
	await openPage(page, ENGLISH_OPENJOT)
	const radios = page.locator(".openjot-tour-radio")
	await expect(radios).toHaveCount(DICTIONARY.screenCaptions.length)
	for (const [index, caption] of DICTIONARY.screenCaptions.entries()) {
		await expect(radios.nth(index)).toHaveAccessibleDescription(caption)
	}
})

test("the in-app browser note shows with no tap", async ({ page }) => {
	await openPage(page, ENGLISH_OPENJOT)
	await expect(page.getByText(DICTIONARY.inAppTitle)).toBeVisible()
	await expect(page.getByText(DICTIONARY.inAppText)).toBeVisible()
})

test("the arrow keys move between the tour's tabs", async ({ page }) => {
	await openPage(page, ENGLISH_OPENJOT)
	await page.locator(".openjot-tour-radio").first().focus()
	await page.keyboard.press("ArrowRight")
	await expect(page.locator('.openjot-tour-radio[value="2"]')).toBeChecked()
	await expect(panel(page, 2)).toHaveCSS("opacity", "1")
	await page.keyboard.press("ArrowDown")
	await expect(page.locator('.openjot-tour-radio[value="3"]')).toBeChecked()
	await expect(panel(page, 3)).toHaveCSS("opacity", "1")
})

test("the install help and the checksum sit in disclosures that are closed at first", async ({
	page,
}) => {
	await openPage(page, ENGLISH_OPENJOT)
	const trouble = page.locator("details[data-openjot-trouble]")
	const check = page.locator("details[data-openjot-check]")
	await expect(trouble).not.toHaveJSProperty("open", true)
	await expect(check).not.toHaveJSProperty("open", true)
	await trouble.locator("summary").click()
	await expect(trouble).toHaveJSProperty("open", true)
})

test.describe("with JavaScript off", () => {
	test.use({ javaScriptEnabled: false, colorScheme: "light" })

	test("the tour swaps its screenshot by click with no script", async ({ page }) => {
		await page.goto("/openjot/")
		const first = panel(page, 1)
		await expect(first).toHaveCSS("opacity", "1")
		await page.locator(".openjot-tour-tab").nth(1).click()
		await expect(page.locator('.openjot-tour-radio[value="2"]')).toBeChecked()
		await expect(panel(page, 2)).toHaveCSS("opacity", "1")
		await expect(first).toHaveCSS("opacity", "0")
	})
})
