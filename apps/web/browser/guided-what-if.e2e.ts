import { expect, test } from "@playwright/test"
import { BASE_URL } from "./base-url"

// Under the one-plan MVP (web ADR 0049) there is no plan menu and no New plan drawer, so a guided Save while a
// What-if holds a plan cannot be reached. The guided route still answers, with the one-plan sentence instead.
test("the plan menu is gone and /plans/new/ keeps one plan", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await page.goto(`${BASE_URL}/plans/new/?demo=1`)
	await expect(page.getByRole("button", { name: /Change plan/ })).toHaveCount(0)
	await expect(page.getByRole("menuitem", { name: "New plan" })).toHaveCount(0)
	await expect(page.getByText("You already have a plan. The MVP keeps one plan.")).toBeVisible()
	await expect(page.getByRole("link", { name: "Go to Plan" })).toHaveAttribute(
		"href",
		/\/projection\//,
	)
})
