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
	const marked = page.locator("tr.bg-secondary")
	await expect(marked).toHaveCount(1)
	await expect(marked).toContainText("1 Jun 2051")
	await expect(page.getByRole("button", { name: "Today" })).toBeVisible()

	await page.emulateMedia({ media: "print" })
	await expect(page.locator("[data-print-header]")).toContainText("Viewing Jun 2051")
	await expect(page.locator("[data-viewing-date]")).toBeHidden()
})
