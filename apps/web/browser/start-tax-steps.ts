import { expect, type Page } from "@playwright/test"

/** Blocking 2: a Tax-free kind focuses its row's Change control, and picking a kind returns focus there. */
export async function chooseKindAt360(page: Page): Promise<void> {
	const ploy = page.locator('[data-tax-return="me"]')
	await page.locator("#tax-change-in-1").click()
	await ploy.getByRole("button", { name: "Tax-free (gift, scholarship)" }).click()
	await page.getByRole("button", { name: "Next: when you stop" }).click()
	await expect(page.locator("#tax-change-in-1")).toBeFocused()
	await expect(page.locator("#tax-kind-in-1-problem")).toBeInViewport()
	await page.locator("#tax-change-in-1").click()
	await ploy.getByRole("button", { name: "Salary and wages · 40(1)" }).click()
	await expect(page.locator("#tax-change-in-1")).toBeFocused()
}

/** Blocking 1: a correction keeps the insurance disclosure open, and Next reopens it while a problem sits inside. */
export async function correctInsuranceAt1280(page: Page): Promise<void> {
	const disclosure = page.locator("details:has(#tax-extra-life)")
	const life = page.locator("#tax-extra-life")
	const next = page.getByRole("button", { name: "Next: when you stop" })
	await disclosure.locator("summary").click()
	await life.fill("abc")
	await disclosure.locator("summary").click()
	await expect(disclosure).not.toHaveJSProperty("open", true)
	await next.click()
	await expect(disclosure).toHaveJSProperty("open", true)
	await expect(life).toBeFocused()
	await life.press("Control+A")
	await page.keyboard.type("5000")
	await expect(disclosure).toHaveJSProperty("open", true)
	await expect(life).toBeFocused()
	await expect(life).toHaveValue("5000")
	await life.fill("abc")
	await disclosure.locator("summary").click()
	await next.click()
	await expect(disclosure).toHaveJSProperty("open", true)
	await expect(life).toBeFocused()
	await life.fill("")
}

/** The projection's tax years, as `traj projection run --json` prints them. */
export interface TaxRun {
	readonly asOf: string
	readonly taxYears: readonly {
		readonly from: string
		readonly partial: boolean
		readonly due: string
		readonly filer?: string
	}[]
}

/** The first full tax year's rows, from the CLI's own dates compared as strings. */
export function firstFull(run: TaxRun): readonly TaxRun["taxYears"][number][] {
	const full = run.taxYears.filter((year) => !year.partial && year.from >= run.asOf)
	const from = full.map((year) => year.from).sort()[0]
	return from === undefined ? [] : full.filter((year) => year.from === from)
}
