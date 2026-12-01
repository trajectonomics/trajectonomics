import { expect, type Page } from "@playwright/test"
import { fillYou } from "./start-you"

/** The accounts `account list` states. */
export interface Accounts {
	readonly accounts: readonly {
		readonly id: string
		readonly name: string
		readonly type: string
	}[]
}

/** Saves a couple through You, one salary through Work and Food through Spending, leaving Have & owe open. */
export async function saveToHave(page: Page, width: number, url: string): Promise<Error[]> {
	const errors = await fillYou(page, width, url)
	await page.getByRole("button", { name: "Next: work" }).click()
	await expect(page).toHaveURL(/\/start\/work\/$/, { timeout: 120_000 })
	await page
		.locator('[aria-labelledby="work-me-work"]')
		.getByRole("button", { name: "Teacher", exact: true })
		.click()
	await page.locator("#work-in-1-amount").fill("30000")
	await page.getByRole("button", { name: "Next: spending" }).click()
	await expect(page).toHaveURL(/\/start\/spending\/$/, { timeout: 120_000 })
	await page.locator("#spend-cat-1-amount").fill("8000")
	await page.getByRole("button", { name: "Next: what you have" }).click()
	await expect(page).toHaveURL(/\/start\/have\/$/, { timeout: 120_000 })
	await expect(
		page.getByRole("heading", { name: "What do you have, and what do you owe?" }),
	).toBeVisible()
	return errors
}
