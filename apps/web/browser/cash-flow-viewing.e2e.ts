import { expect, test } from "@playwright/test"
import { openDemo } from "./demo"

// The Reporting year on Cash flow (web ADR 0036, slice 3b): the page reads the year that holds the month
// in ?at=, and the picker moves it.

test("Cash flow reads the Reporting year that holds ?at=, and a chosen year moves it", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/cash-flow/?at=2030-06", { theme: "light" })
	await expect(page.getByText("1 Jan 2030 to 31 Dec 2030.")).toBeVisible()

	await page.locator("#viewing-year-select").selectOption("2031")
	await expect(page).toHaveURL(/[?&]at=2031-06/)
	await expect(page.getByText("1 Jan 2031 to 31 Dec 2031.")).toBeVisible()
})
