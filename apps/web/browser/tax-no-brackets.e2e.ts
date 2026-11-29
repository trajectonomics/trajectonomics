import { expect, test } from "@playwright/test"
import { openDemo } from "./demo"

// The Tax page dropped Your brackets (#1069): the rate steps and their facts carry the rates instead.

test("the Tax page has no Your brackets section, but keeps the rate steps and their facts", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/tax/", { theme: "light" })
	await expect(page.locator("[data-tax-rate-steps]")).toBeVisible()
	await expect(page.locator("[data-tax-rate-facts]")).toBeVisible()
	await expect(page.locator("#tax-brackets-title")).toHaveCount(0)
	await expect(page.getByRole("heading", { name: "Your brackets" })).toHaveCount(0)
	await expect(page.getByText("more taxable income before the next rate")).toHaveCount(0)
	await expect(page.getByRole("link", { name: "Lower it with allowances" })).toHaveCount(0)
})
