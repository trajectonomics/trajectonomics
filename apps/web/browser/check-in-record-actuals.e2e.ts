import { expect, test } from "@playwright/test"
import { SCRATCH_ORIGIN } from "./base-url"
import { chooseBeforeLoad, settle } from "./demo"
import { readScratchLedger, scratchTraj } from "./scratch-cli"

// Check in posts one month's income and spending through `traj tx import -`, then the ledger is read back with
// `traj tx list --json` on the same scratch home the server used. This writes, so it runs alone in its project.
test.describe.configure({ mode: "serial", timeout: 180_000 })

const SHOTS = "screenshots"

test("records an income and a spending entry and reads both back from the ledger", async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: 800 })
	await chooseBeforeLoad(page, { theme: "light" })
	await page.goto(`${SCRATCH_ORIGIN}/check-in/?scenario=shared-360`)
	await settle(page, "light")

	const section = page.locator('section[aria-labelledby="check-in-actuals"]')
	await expect(
		section.getByRole("heading", { level: 2, name: "What happened this month" }),
	).toBeVisible()
	await section.getByRole("button", { name: "Record what happened" }).click()

	const dialog = page.getByRole("dialog")
	await expect(dialog).toBeVisible()
	await dialog.locator("#actuals-against").selectOption({ label: "Bank" })
	await dialog.getByLabel("Salary", { exact: true }).fill("1000")
	await dialog.getByLabel("Rent", { exact: true }).fill("500")
	await page.screenshot({ path: `${SHOTS}/actuals-360-form.png`, fullPage: true })

	await dialog.getByRole("button", { name: "Check before saving" }).click()
	await expect(
		dialog.getByText("Here is what traj would write. Nothing is saved yet."),
	).toBeVisible({
		timeout: 120_000,
	})
	await expect(dialog).toContainText("from Salary to Bank")
	await expect(dialog).toContainText("from Bank to Rent")
	await page.screenshot({ path: `${SHOTS}/actuals-360-preview.png`, fullPage: true })

	await page.setViewportSize({ width: 1280, height: 900 })
	await page.screenshot({ path: `${SHOTS}/actuals-1280-preview.png`, fullPage: true })
	await dialog.getByRole("button", { name: "Back" }).click()
	await expect(dialog.getByRole("button", { name: "Check before saving" })).toBeVisible()
	await page.screenshot({ path: `${SHOTS}/actuals-1280-form.png`, fullPage: true })

	await page.setViewportSize({ width: 360, height: 800 })
	await dialog.getByRole("button", { name: "Check before saving" }).click()
	await expect(dialog.getByRole("button", { name: "Save to ledger" })).toBeVisible({
		timeout: 120_000,
	})
	await dialog.getByRole("button", { name: "Save to ledger" }).click()
	await expect(dialog.getByText(/Saved 2 entries to Oct 2026\./)).toBeVisible({ timeout: 120_000 })
	await dialog.getByRole("button", { name: "Done" }).click()
	await expect(dialog).toBeHidden()

	const ledger = await readScratchLedger()
	const accounts = (await scratchTraj(ledger.traj, ledger.home, ["account", "list"])) as {
		accounts: { id: string; name: string }[]
	}
	const idOf = (name: string): string =>
		accounts.accounts.find((account) => account.name === name)?.id ?? ""
	const listed = (await scratchTraj(ledger.traj, ledger.home, ["tx", "list"])) as {
		transactions: { memo: string | null; externalRef: string | null }[]
	}
	const written = listed.transactions.filter((tx) => tx.memo === "Recorded in Check in")
	expect(written).toHaveLength(2)
	const refs = written.map((tx) => tx.externalRef ?? "")
	expect(refs.some((ref) => ref.endsWith(`:${idOf("Salary")}`))).toBe(true)
	expect(refs.some((ref) => ref.endsWith(`:${idOf("Rent")}`))).toBe(true)
})
