import { expect, type Page } from "@playwright/test"
import { fillYou } from "./start-you"

/** The scenario `scenario show` states, with the tax profile and household the Tax save writes. */
export interface TaxPlan {
	readonly scenario: {
		readonly household: {
			readonly married?: boolean
			readonly people: readonly { readonly id: string; readonly role: string }[]
		} | null
		readonly tax?: {
			readonly filingStatus?: string
			readonly returns?: Readonly<
				Record<string, { readonly children?: number; readonly socialSecurity?: number }>
			>
		} | null
		readonly taxed?: boolean
	}
}

/** Saves You (a couple and a child), Work (Teacher ฿30,000 and Engineer ฿28,000), Spending (Food) and Have (Skip). */
export async function saveToTax(page: Page, width: number, url: string): Promise<Error[]> {
	const errors = await fillYou(page, width, url)
	await page.getByRole("button", { name: "Next: work" }).click()
	await expect(page).toHaveURL(/\/start\/work\/$/, { timeout: 120_000 })
	await page
		.locator('[aria-labelledby="work-me-work"]')
		.getByRole("button", { name: "Teacher", exact: true })
		.click()
	await page.locator("#work-in-1-amount").fill("30000")
	await page
		.locator('[aria-labelledby="work-partner-work"]')
		.getByRole("button", { name: "Engineer or IT", exact: true })
		.click()
	await page.locator("#work-in-2-amount").fill("28000")
	await page.getByRole("button", { name: "Next: spending" }).click()
	await expect(page).toHaveURL(/\/start\/spending\/$/, { timeout: 120_000 })
	await page.locator("#spend-cat-1-amount").fill("8000")
	await page.getByRole("button", { name: "Next: what you have" }).click()
	await expect(page).toHaveURL(/\/start\/have\/$/, { timeout: 120_000 })
	await page.getByRole("link", { name: "Skip for now" }).click()
	await expect(page).toHaveURL(/\/start\/tax\/$/, { timeout: 120_000 })
	await expect(page.getByRole("heading", { name: "Let's check your tax" })).toBeVisible()
	return errors
}
