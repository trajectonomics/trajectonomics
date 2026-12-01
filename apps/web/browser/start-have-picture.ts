import { expect, type Locator, type Page } from "@playwright/test"
import { SCREENSHOTS } from "./demo"
import { checkRules } from "./start-have-rules"

/** One new Account typed into the form: the tile it comes from (none for the opening prompt), name and amount. */
interface Typed {
	readonly tile?: "Bank account" | "Loan or mortgage"
	readonly name: string
	readonly value: string
}

/** An asset larger than the one debt beside it, which a bar per column drew over its neighbours' labels. */
const ASSET_LARGER: readonly Typed[] = [
	{ name: "Savings", value: "500000" },
	{ tile: "Loan or mortgage", name: "Car loan", value: "300000" },
]

/** Four assets under one person, with long amounts. */
const FOUR_ASSETS: readonly Typed[] = [
	{ name: "Savings", value: "1250000" },
	{ tile: "Bank account", name: "Emergency fund", value: "2480000" },
	{ tile: "Bank account", name: "Brokerage account", value: "1875000" },
	{ tile: "Bank account", name: "Cooperative shares", value: "1250000" },
]

/** Reloads the step, so its drafts are gone, then types the rows into it. Nothing is written. */
async function typeRows(page: Page, rows: readonly Typed[]): Promise<void> {
	await page.reload()
	for (const [index, row] of rows.entries()) {
		if (row.tile !== undefined) {
			await page.getByRole("button", { name: "+ Add" }).click()
			await page.getByRole("button", { name: row.tile, exact: true }).click()
		}
		await page.locator(`#have-${index + 1}-name`).fill(row.name)
		await page.locator(`#have-${index + 1}-value`).fill(row.value)
	}
}

/** The drawing as a person sees it: the left half from 1024px, and the sheet the strip opens on a phone. */
async function openPicture(page: Page, width: number): Promise<Locator> {
	if (width >= 1024) return page.locator("aside [data-have-scene]")
	await page.locator("[data-start-strip]").click()
	return page.locator("dialog[open] [data-have-scene]")
}

/** Types both cases into step Have & owe, checks each picture, and leaves the step as it opened. */
export async function checkPicture(page: Page, width: number): Promise<void> {
	await typeRows(page, ASSET_LARGER)
	const two = await checkRules(page, width, await openPicture(page, width), 2)
	const [asset, debt] = two.bars
	expect([asset?.side, debt?.side]).toEqual(["have", "owe"])
	expect((debt?.width ?? 0) / (asset?.width ?? 1)).toBeCloseTo(0.6, 1)
	await page.screenshot({ path: `${SCREENSHOTS}/start/${width}/have-asset-larger.png` })

	await typeRows(page, FOUR_ASSETS)
	await checkRules(page, width, await openPicture(page, width), 4)
	await page.screenshot({ path: `${SCREENSHOTS}/start/${width}/have-many.png` })
	await page.reload()
}
