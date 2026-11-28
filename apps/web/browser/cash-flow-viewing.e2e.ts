import { expect, test } from "@playwright/test"
import { openDemo } from "./demo"

// The viewing date on Cash flow (web ADR 0033, slice 6): the page reads the roll-up that holds the month in ?at=,
// and the picker moves it.

test("Cash flow reads the roll-up that holds ?at=, and a chosen year moves it", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/cash-flow/?at=2030-06", { theme: "light" })
	await expect(
		page.getByText("Jun 2030 is in the year from 31 Oct 2029 to 30 Oct 2030."),
	).toBeVisible()

	await page.locator("#viewing-year-select").selectOption("2031")
	await expect(page).toHaveURL(/[?&]at=2031-06/)
	await expect(
		page.getByText("Jun 2031 is in the year from 31 Oct 2030 to 30 Oct 2031."),
	).toBeVisible()
})
