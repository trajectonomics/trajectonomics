import { expect, type Page, test } from "@playwright/test"
import { ONE_PLAN_MVP } from "../src/lib/view/mvp"
import { openDemo, THEMES } from "./demo"
import { measureOverflow } from "./fit"
import { viewingInput, viewingOptions } from "./viewing-date"

// The span toggle and the Demo's missing months (web ADR 0047): Month is the default, Year writes `?span=year`,
// and a month outside the Demo's first year is a quiet note with a link to the Year view.

/** The group the toggle and the viewing menu share, beside the plan button in the top bar. */
function group(page: Page) {
	return page.locator("header fieldset:has(input[name='span'])")
}

test("Cash flow opens in Month view with no span in the address", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/cash-flow/", { theme: "light" })
	await expect(page.getByRole("radio", { name: "Month" })).toBeChecked()
	await expect(page).toHaveURL((url) => !url.searchParams.has("span"))
	await expect(page.locator("[data-month-strip]")).toBeVisible()
})

test("clicking Year writes span=year, keeps the month and shows a year menu", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/cash-flow/?at=2027-03", { theme: "light" })
	await group(page).getByText("Year", { exact: true }).click()
	await expect(page).toHaveURL((url) => url.searchParams.get("span") === "year")
	await expect(page).toHaveURL(/at=2027-03/)
	await expect(page.getByRole("radio", { name: "Year" })).toBeChecked()
	await expect(page.locator("[data-focus-heading]")).toContainText(
		"Where does your money go in 2027?",
	)
	await viewingInput(page).focus()
	await expect(viewingOptions(page).filter({ hasText: "This year" })).toHaveCount(1)
	await expect(viewingInput(page)).toHaveValue("2027")
})

test("the Demo's missing months are a quiet note whose link opens Year", async ({ page }) => {
	await openDemo(page, "/cash-flow/?at=2027-03", { theme: "light" })
	const note = page.getByText(
		"The demo has months up to Dec 2026. Your own plan shows every month.",
	)
	await expect(note).toBeVisible()
	await expect(page.locator('[role="alert"]')).toHaveCount(0)
	await expect(page.locator("[data-breakdown-retry]")).toHaveCount(0)
	await expect(page.locator("[data-month-strip]")).toHaveCount(0)
	await page.getByRole("link", { name: "See 2027 as a year →" }).click()
	await expect(page).toHaveURL((url) => url.searchParams.get("span") === "year")
	await expect(page).toHaveURL(/at=2027-03/)
	await expect(page.locator("[data-focus-heading]")).toContainText(
		"Where does your money go in 2027?",
	)
})

for (const theme of THEMES) {
	test(`the top bar fits 360px in the ${theme} theme with both controls`, async ({ page }) => {
		test.skip(ONE_PLAN_MVP, "hidden in the one-plan MVP (web ADR 0051)")
		await page.setViewportSize({ width: 360, height: 800 })
		await openDemo(page, "/cash-flow/", { theme })
		const fit = await measureOverflow(page, true)
		expect(fit.tables, "tables outside a scroll box").toEqual([])
		expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
		const header = await page.evaluate(() => {
			const bar = document.querySelector("header")
			return bar === null ? null : { scroll: bar.scrollWidth, client: bar.clientWidth }
		})
		expect(header?.scroll, "the header's scroll width").toBeLessThanOrEqual(header?.client ?? 0)
		const plan = await page.getByRole("button", { name: /^Plan: / }).boundingBox()
		const year = await page.getByRole("radio", { name: "Year" }).boundingBox()
		const input = await viewingInput(page).boundingBox()
		expect(year?.y ?? 0, "the toggle wraps under the plan button").toBeGreaterThan(
			(plan?.y ?? 0) + (plan?.height ?? 0) - 2,
		)
		expect(year?.x ?? 0, "the toggle sits left of the menu").toBeLessThan(input?.x ?? 0)
	})

	test(`the top bar fits 360px in the ${theme} theme with the MVP's controls`, async ({ page }) => {
		test.skip(!ONE_PLAN_MVP, "the MVP hides the plan button (web ADR 0051)")
		await page.setViewportSize({ width: 360, height: 800 })
		await openDemo(page, "/cash-flow/", { theme })
		const fit = await measureOverflow(page, true)
		expect(fit.tables, "tables outside a scroll box").toEqual([])
		expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
		const header = await page.evaluate(() => {
			const bar = document.querySelector("header")
			return bar === null ? null : { scroll: bar.scrollWidth, client: bar.clientWidth }
		})
		expect(header?.scroll, "the header's scroll width").toBeLessThanOrEqual(header?.client ?? 0)
		await expect(page.getByRole("button", { name: /^Plan: / })).toHaveCount(0)
		const year = await page.getByRole("radio", { name: "Year" }).boundingBox()
		const input = await viewingInput(page).boundingBox()
		expect(year?.x ?? 0, "the toggle sits left of the viewing menu").toBeLessThan(input?.x ?? 0)
	})
}
