import { expect, test } from "@playwright/test"
import { openHosted } from "./hosted"

// A disclosure only opens words beside a figure, so the fence keeps the chance info tip on (web ADR 0028).
test("the hosted Demo keeps the chance info tip on", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 })
	await openHosted(page, "/chance/", "light")
	const button = page.locator('button[data-info-tip][aria-label="How the chance is worked out"]')
	await expect(button).toBeEnabled()
	await expect(button).not.toHaveAttribute("title", /.+/)
	await button.click()
	await expect(page.locator("[data-info-tip-body]").first()).toBeVisible()
})
