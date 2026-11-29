import { expect, type Page, test } from "@playwright/test"
import { openDemo, SCREENSHOTS, THEMES } from "./demo"
import { measureOverflow } from "./fit"
import { skipMaskingCheck } from "./masking"

// The Tax page opens on a pyramid of the year's brackets, filled from the bottom up by the income in each one.
// The two rates that used to sit in cards are written beside it, and the phone keeps the whole picture on screen.

const WIDTHS = [360, 1280] as const

async function fits(page: Page): Promise<void> {
	const fit = await measureOverflow(page, true)
	expect(fit.tables, "tables outside a scroll box").toEqual([])
	expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
}

for (const width of WIDTHS) {
	for (const theme of THEMES) {
		test(`the Tax pyramid and its two rates open at ${width}px in the ${theme} theme`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: 800 })
			await openDemo(page, "/tax/", { theme })
			const pyramid = page.locator("[data-tax-pyramid]")
			await expect(pyramid).toBeVisible()
			await expect(pyramid.locator("li")).toHaveCount(8)
			await expect(pyramid).toContainText("and above")
			const facts = page.locator("[data-tax-pyramid-facts]")
			await expect(facts).toContainText("Top rate 20%")
			await expect(facts).toContainText("9.16% of income paid in tax")
			await expect(page.getByText("What this rate means")).toHaveCount(0)
			await expect(page.getByText("What this share means")).toHaveCount(0)
			await expect(page.locator("[data-primary-action]")).toHaveText("Save up to 91.7k →")
			await page.screenshot({
				path: `${SCREENSHOTS}/tax-pyramid/${width}/${theme}.png`,
				fullPage: true,
			})
			await fits(page)
		})
	}
}

for (const width of WIDTHS) {
	test(`the Tax pyramid shows no figure with Hide amounts on at ${width}px`, async ({ page }) => {
		skipMaskingCheck()
		await page.setViewportSize({ width, height: 800 })
		await openDemo(page, "/tax/", { theme: "light", hideAmounts: true })
		const focus = page.locator("[data-focus-section]")
		const text = (await focus.textContent()) ?? ""
		expect(text).toContain("•••••")
		for (const figure of ["99k", "91.7k", "150k", "170k", "5M"]) {
			expect(text, `the figure ${figure}`).not.toContain(figure)
		}
		await expect(page.locator("[data-primary-action]")).toHaveText("Save up to ••••• →")
		await fits(page)
	})
}

test("the Tax page has no Your brackets section, but keeps the pyramid and its rates", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/tax/", { theme: "light" })
	await expect(page.locator("[data-tax-pyramid]")).toBeVisible()
	await expect(page.locator("#tax-brackets-title")).toHaveCount(0)
	await expect(page.getByRole("heading", { name: "Your brackets" })).toHaveCount(0)
	await expect(page.getByText("more taxable income before the next rate")).toHaveCount(0)
	await expect(page.getByRole("link", { name: "Lower it with allowances" })).toHaveCount(0)
	await page.screenshot({
		path: `${SCREENSHOTS}/tax-without-brackets-1280.png`,
		fullPage: true,
	})
})

test("the Tax pyramid follows the Return chosen by ?return=", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 })
	await openDemo(page, "/tax/?scenario=separate", { theme: "light" })
	await expect(page.getByRole("radio", { name: "You", exact: true })).toBeChecked()
	await expect(page.locator("[data-tax-pyramid-facts]")).toContainText("Top rate 20%")
	await expect(page.locator("[data-tax-pyramid-facts]")).toContainText("8.33%")
	await fits(page)
	await page
		.getByRole("group", { name: "Return" })
		.getByText("Your partner", { exact: true })
		.click()
	await expect(page.getByRole("radio", { name: "Your partner" })).toBeChecked()
	await expect(page.locator("[data-focus-heading]")).toContainText("4.6k THB")
	await expect(page.locator("[data-tax-pyramid]")).toBeVisible()
	await expect(page.locator("[data-tax-pyramid-facts]")).toContainText("Top rate 5%")
	await expect(page.locator("[data-tax-pyramid-facts]")).toContainText("0.91%")
	await fits(page)
})
