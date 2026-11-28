import { expect, test } from "@playwright/test"
import { openDemo } from "./demo"

// The viewing date on Withdrawals (web ADR 0033): the focus and the marked table row read the Rule year that
// holds the month, the picker shows it, and a printed page names it.
test("the viewing date picks the Rule year, marks it and prints it", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/optimize/withdrawals/?at=2051-06", { theme: "light" })

	await expect(page.locator("[data-focus-heading]")).toContainText(
		"What could you spend in retirement? 888k THB. From Jun 2051, 4.39% of your savings.",
	)
	await expect(page.locator("#viewing-year-select")).toHaveValue("2051")
	await expect(page.locator("#viewing-month-select")).toHaveValue("06")

	// The table states each Rule year, and the month's own row is the one marked.
	const marked = page.locator('tr[aria-current="date"]')
	await expect(marked).toHaveCount(1)
	await expect(marked).toContainText("1 Jun 2051")
	await expect(page.getByRole("button", { name: "Today" })).toBeVisible()

	await page.emulateMedia({ media: "print" })
	const heading = page.locator("[data-print-header]")
	await expect(heading).toBeVisible()
	await expect(heading).toContainText("Viewing Jun 2051")
	await expect(page.locator("[data-viewing-date]")).toBeHidden()
	await expect(marked).toBeVisible()
})

test("a month picked on the page is written into the address", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/optimize/withdrawals/", { theme: "light" })
	await page.locator("#viewing-year-select").selectOption("2051")
	await expect(page).toHaveURL(/[?&]at=2051-10/)
	await page.locator("#viewing-month-select").selectOption("03")
	await expect(page).toHaveURL(/[?&]at=2051-03/)
	await expect(page.locator("[data-focus-heading]")).toContainText("From Jun 2050")
})

test("the last Rule year keeps its marked border, and the month sits under its column", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/optimize/withdrawals/?at=2053-12", { theme: "light" })
	const row = page.locator('tr[aria-current="date"]')
	await expect(row).toContainText("1 Jun 2053")
	const border = await row.evaluate((element) => getComputedStyle(element).borderLeftWidth)
	expect(border, "the marked last row's left border").toBe("4px")

	const bar = page.locator('[data-active-rule-year="3"]')
	const tick = page.locator('[data-rule-year-tick="3"]')
	await expect(bar).toHaveCount(1)
	await expect(tick).toHaveText("Jun 2053")
	const [barBox, tickBox] = [await bar.boundingBox(), await tick.boundingBox()]
	expect(barBox).not.toBeNull()
	expect(tickBox).not.toBeNull()
	const center = (tickBox?.x ?? 0) + (tickBox?.width ?? 0) / 2
	expect(center, "the tick's centre inside the accented column").toBeGreaterThanOrEqual(
		barBox?.x ?? 0,
	)
	expect(center).toBeLessThanOrEqual((barBox?.x ?? 0) + (barBox?.width ?? 0))
})
