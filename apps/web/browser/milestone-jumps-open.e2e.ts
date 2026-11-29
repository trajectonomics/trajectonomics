import { expect, test } from "@playwright/test"
import { openDemo } from "./demo"

// How the Milestones menu opens, and the chips on paper (web ADR 0037).

test("a click opens the menu on the month on screen", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/cash-flow/?at=2039-03", { theme: "light" })
	await page.getByRole("button", { name: "Milestones" }).click()
	const menu = page.getByRole("menu", { name: "Milestones" })
	await expect(menu.getByRole("menuitem", { name: "10M net worth, Mar 2039" })).toBeFocused()
})

test("the chips print under the chart, so the dots have names on paper", async ({ page }) => {
	await page.setViewportSize({ width: 1032, height: 800 })
	await openDemo(page, "/", { theme: "light" })
	await page.emulateMedia({ media: "print" })
	await expect(page.getByRole("button", { name: "Car paid off, Jan 2031" })).toBeVisible()
	await expect(page.getByRole("button", { name: "10M net worth, Mar 2039" })).toBeVisible()
})
