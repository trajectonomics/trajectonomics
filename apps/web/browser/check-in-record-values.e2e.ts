import { expect, test } from "@playwright/test"
import { SCRATCH_ORIGIN } from "./base-url"
import { chooseBeforeLoad, settle } from "./demo"

// Check in records today's values where the person already sees each account, then reads the new figure from the
// Snapshot the Edit answers with. This writes for real, so it runs alone on the shared scratch ledger.

test.describe.configure({ mode: "serial", timeout: 180_000 })

test("records one value on Check in and reads it back in the account row", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 })
	await chooseBeforeLoad(page, { theme: "light" })
	await page.goto(`${SCRATCH_ORIGIN}/check-in/?scenario=shared-360`)
	await settle(page, "light")

	const section = page.locator('section[aria-labelledby="check-in-accounts"]')
	await expect(
		section.getByRole("heading", { level: 2, name: "Where each account stands" }),
	).toBeVisible()
	await section.getByRole("button", { name: "Record today's values" }).click()

	const dialog = page.getByRole("dialog")
	await expect(dialog).toBeVisible()
	await dialog.getByLabel("Bank", { exact: true }).fill("1234.56")
	await dialog.locator("#value-against").selectOption({ index: 1 })
	await dialog.getByRole("button", { name: "Save", exact: true }).click()

	await expect(dialog.getByRole("status")).toBeVisible({ timeout: 120_000 })
	await expect(dialog).toContainText("1,234.56")
	await dialog.getByRole("button", { name: "Done" }).click()
	await expect(dialog).toBeHidden()

	const bank = section.getByRole("listitem").filter({ hasText: "Bank" }).first()
	await expect(bank).toContainText("1,234.56")
})
