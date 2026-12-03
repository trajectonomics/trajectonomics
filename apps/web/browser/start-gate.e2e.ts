import { expect, type Page, test } from "@playwright/test"
import { type StartSeed, startNoLedger } from "./no-ledger"

// The start gate on real `traj` ledgers (design A): a scratch TRAJ_HOME is seeded with the workspace CLI before an
// editable Dashboard starts, and `/` is opened as a person would. Every case also fails on an uncaught page error:
// the gate runs in an effect, where a bad target leaves a blank "Loading…" page instead of a visible failure.

/** Collects the page errors an uncaught failure in the browser raises; the test asserts it stayed empty. */
function pageErrors(page: Page): Error[] {
	const errors: Error[] = []
	page.on("pageerror", (error) => errors.push(error))
	return errors
}

/** Starts the seeded server, runs one check against it, and stops it even when the check fails. */
async function onSeed(seed: StartSeed, check: (url: string) => Promise<void>): Promise<void> {
	const { server, stop } = await startNoLedger(seed)
	try {
		await check(server.url)
	} finally {
		await stop()
	}
}

test("an empty ledger opens Home on You, with no page error", async ({ page }) => {
	const errors = pageErrors(page)
	await onSeed("empty", async (url) => {
		await page.goto(url)
		await expect(page).toHaveURL(/\/start\/you\/$/, { timeout: 30_000 })
		await expect(page.getByRole("heading", { name: "Who's in your plan?" })).toBeVisible()
	})
	expect(errors).toEqual([])
})

test("a setup plan stopped after Work opens Home on Spending", async ({ page }) => {
	const errors = pageErrors(page)
	await onSeed("plan", async (url) => {
		await page.goto(url)
		await expect(page).toHaveURL(/\/start\/spending\/$/, { timeout: 30_000 })
		await expect(
			page.getByRole("heading", { name: "What does life cost each month?" }),
		).toBeVisible()
	})
	expect(errors).toEqual([])
})

test("accounts with no plan keep Home on Overview, and its prompt runs the setup", async ({
	page,
}) => {
	const errors = pageErrors(page)
	await onSeed("accounts", async (url) => {
		await page.goto(url)
		await expect(page).toHaveURL(url)
		const action = page.locator("[data-primary-action]")
		await expect(action).toHaveText("Set up a first plan")
		await action.click()
		await expect(page).toHaveURL(/\/start\/you\/$/, { timeout: 30_000 })
		await expect(page.getByRole("heading", { name: "Who's in your plan?" })).toBeVisible()
		await expect(page.getByText("Your plan was made in openretire.")).toHaveCount(0)
	})
	expect(errors).toEqual([])
})

test("Home after another page resumes the setup, once", async ({ page }) => {
	const errors = pageErrors(page)
	await onSeed("empty", async (url) => {
		await page.goto(`${url}net-worth/`)
		await expect(page).toHaveURL(/\/net-worth\/$/)
		await page
			.getByRole("navigation", { name: "Pages" })
			.getByRole("link", { name: "Overview", exact: true })
			.click()
		await expect(page).toHaveURL(/\/start\/you\/$/, { timeout: 30_000 })
		await expect(page.getByRole("heading", { name: "Who's in your plan?" })).toBeVisible()
	})
	expect(errors).toEqual([])
})
