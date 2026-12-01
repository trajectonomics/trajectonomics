import { expect, type Page } from "@playwright/test"
import { chooseBeforeLoad, SCREENSHOTS } from "./demo"

/** The household `scenario show "My plan" --json` states, as step You's check reads it. */
export interface Shown {
	readonly scenario: {
		readonly main?: boolean
		readonly household: {
			readonly people: readonly {
				readonly id: string
				readonly displayLabel?: string
				readonly role: string
				readonly born: string
				readonly lifeExpectancy: number
				readonly gender?: string
				readonly relation?: string
				readonly work?: string
			}[]
			readonly owners?: readonly { readonly path: string; readonly person: string }[]
			readonly pot?: readonly { readonly person: string; readonly amount: string }[]
		} | null
		readonly document?: {
			readonly flows: readonly {
				readonly id: string
				readonly kind: string
				readonly displayLabel?: string
				readonly amount?: string
				readonly frequency?: string
				readonly end?: string
			}[]
		}
	}
}

/** Opens step You, fills yourself, a partner and a child, and returns the page errors it saw. */
export async function fillYou(page: Page, width: number, url: string): Promise<Error[]> {
	const errors: Error[] = []
	page.on("pageerror", (error) => errors.push(error))
	await page.setViewportSize({ width, height: 800 })
	await chooseBeforeLoad(page, { theme: "light" })
	await page.goto(`${url}start/you/`)
	await expect(page.getByRole("heading", { name: "Who's in your plan?" })).toBeVisible()
	await page.screenshot({ path: `${SCREENSHOTS}/start/${width}/you-empty.png`, fullPage: true })

	await page.locator("#you-me-name").fill("Ploy")
	await page
		.locator('[aria-labelledby="you-me-you-are"]')
		.getByRole("button", { name: "Woman", exact: true })
		.click()
	await page.getByRole("button", { name: "+ Add partner" }).click()
	await expect(page.getByRole("button", { name: "+ Add partner" })).toHaveCount(0)
	await page.locator("#you-partner-name").fill("Ton")
	await page
		.locator('[aria-labelledby="you-partner-you-are"]')
		.getByRole("button", { name: "Man", exact: true })
		.click()
	await page.getByRole("button", { name: "+ Add someone you look after" }).click()
	await page.getByRole("button", { name: "Child", exact: true }).click()
	await page.getByLabel("Name", { exact: true }).fill("Mai")
	return errors
}
