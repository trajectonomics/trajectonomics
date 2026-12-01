import { expect, type Page } from "@playwright/test"
import type { NoLedgerServer } from "./no-ledger"
import { scratchTraj } from "./scratch-cli"
import { fillYou } from "./start-you"

/** The accounts `account list` states. */
export interface Accounts {
	readonly accounts: readonly {
		readonly id: string
		readonly name: string
		readonly type: string
	}[]
}

/** The scenario `scenario show` states, with the plan's own Accounts. */
export interface Plan {
	readonly scenario: {
		readonly main?: boolean
		readonly household: {
			readonly people: readonly { readonly id: string; readonly role: string }[]
			readonly owners?: readonly { readonly path: string; readonly person: string }[]
		} | null
		readonly document?: { readonly accounts: readonly { readonly id: string }[] }
	}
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

/**
 * The reviewer's journey: Cash saved owned by the partner, then a row typed as "Cash box" beside it. Reconciling on
 * every read used to drop the row at "Cash", lose its amount and overwrite Cash's owner. The Add and Remove focus
 * moves are checked on the same visit.
 */
export async function saveCashBox(page: Page, server: NoLedgerServer): Promise<void> {
	await page.getByRole("button", { name: "+ Add" }).click()
	await page.getByRole("button", { name: "Cash", exact: true }).click()
	await expect(page.locator("#have-2-name")).toBeFocused()
	await page.locator("#have-2-name").fill("Cash")
	await page.locator("#have-2-value").fill("5000")
	await page.locator("#have-2-owner").selectOption("partner")
	await page.getByRole("button", { name: "Next: your tax" }).click()
	await expect(page).toHaveURL(/\/start\/tax\/$/, { timeout: 120_000 })

	await page.goto(`${server.url}start/have/`)
	await expect(
		page.getByRole("heading", { name: "What do you have, and what do you owe?" }),
	).toBeVisible()
	await page.getByRole("button", { name: "+ Add" }).click()
	await page.getByRole("button", { name: "Cash", exact: true }).click()
	await expect(page.locator("#have-1-name")).toBeFocused()
	await page.locator("#have-1-name").fill("Draft")
	await page.getByRole("button", { name: "Remove Draft of Ploy" }).click()
	await expect(page.getByRole("button", { name: "+ Add" })).toBeFocused()

	await page.getByRole("button", { name: "+ Add" }).click()
	await page.getByRole("button", { name: "Cash", exact: true }).click()
	await expect(page.locator("#have-2-name")).toBeFocused()
	await page.locator("#have-2-name").pressSequentially("Cash box", { delay: 20 })
	await page.locator("#have-2-value").fill("9000")
	await page.getByRole("button", { name: "Next: your tax" }).click()
	await expect(page).toHaveURL(/\/start\/tax\/$/, { timeout: 120_000 })

	const accounts = (await scratchTraj(server.traj, server.home, ["account", "list"])) as Accounts
	const cash = accounts.accounts.find((one) => one.name === "Cash")
	expect(accounts.accounts.find((one) => one.name === "Cash box")?.type).toBe("asset")
	const shown = (await scratchTraj(server.traj, server.home, [
		"scenario",
		"show",
		"My plan",
	])) as Plan
	const owners = new Map(
		(shown.scenario.household?.owners ?? []).map((one) => [one.path, one.person]),
	)
	expect(owners.get(`accounts.${cash?.id}`)).toBe("partner")
}
