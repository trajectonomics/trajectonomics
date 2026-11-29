import { expect, test } from "@playwright/test"
import { BASE_URL } from "./base-url"
import { settle } from "./demo"
import { loopback } from "./pnl-month-loopback"

// A month's P&L read that fails: a final refusal offers no Try again, one the page could not read does (web ADR 0042).
test("a refused read shows its message, and no Try again that would be refused the same", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await loopback(page, () =>
		JSON.stringify({
			ok: false,
			error: {
				code: "invalid_pnl_month",
				exitCode: 1,
				message: "Not a month this Snapshot holds.",
			},
		}),
	)
	await page.goto(`${BASE_URL}/net-worth/?at=2025-06`)
	await settle(page, "light")
	const card = page.locator('section[data-card="P&L, Jun 2025"]')
	await expect(card).toContainText("Not a month this Snapshot holds.")
	await expect(card.getByRole("button", { name: "Try again" })).toHaveCount(0)
})

test("an answer the page cannot read offers Try again", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await loopback(page, () => "not json")
	await page.goto(`${BASE_URL}/net-worth/?at=2025-06`)
	await settle(page, "light")
	const card = page.locator('section[data-card="P&L, Jun 2025"]')
	await expect(card).toContainText("The Dashboard could not reach traj. Try again.")
	await expect(card.getByRole("button", { name: "Try again" })).toBeVisible()
})
