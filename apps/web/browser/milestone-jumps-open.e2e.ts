import { expect, test } from "@playwright/test"
import { openDemo } from "./demo"

// The month the top bar's viewing menu names (web ADR 0039), and the chips on paper (web ADR 0037).

test("the top bar's viewing menu names the month on screen", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/cash-flow/?at=2039-03", { theme: "light" })
	await expect(page.locator("#viewing-date-input")).toHaveValue("Mar 2039")
})

test("the chips print under the chart, so the dots have names on paper", async ({ page }) => {
	await page.setViewportSize({ width: 1032, height: 800 })
	await openDemo(page, "/", { theme: "light" })
	await page.emulateMedia({ media: "print" })
	await expect(page.getByRole("button", { name: "Car paid off, Jan 2031" })).toBeVisible()
	await expect(page.getByRole("button", { name: "10M net worth, Mar 2039" })).toBeVisible()
})
