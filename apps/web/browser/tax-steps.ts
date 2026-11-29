import { expect, type Locator, type Page } from "@playwright/test"
import { measureOverflow } from "./fit"

/** The card under test, and the CLI's compact saving for the Demo's base year. */
export const CARD = "#tax-steps"
export const SAVING = "91.7k"
export const RMF_SAVE = "Save 57,100.00"

/** Both builds open the same page; only the way in differs. */
export type Opener = (page: Page, theme: "light" | "dark") => Promise<void>

/** Captures the whole card: a taller viewport fits it, and the sticky top bar is lifted for the picture only. */
async function shot(page: Page, card: Locator, path: string): Promise<void> {
	const width = page.viewportSize()?.width ?? 1280
	await page.setViewportSize({ width, height: 1200 })
	const style = await page.addStyleTag({ content: "header.sticky { position: static !important }" })
	await card.screenshot({ path })
	await style.evaluate((element) => (element as HTMLElement).remove())
	await page.setViewportSize({ width, height: 800 })
}

/**
 * Walks the checklist the way a person does: reads the figures, skips a step, sees the skip after a
 * reload, shows it again and undoes it. The card must fit the screen at both widths in both themes.
 */
export async function taxStepsCheck(
	page: Page,
	open: Opener,
	theme: "light" | "dark",
	width: number,
	shots = false,
): Promise<void> {
	await page.setViewportSize({ width, height: 800 })
	await open(page, theme)
	const card = page.locator(CARD)
	await expect(card).toBeVisible()
	await expect(card.getByRole("heading", { name: "Lower your tax" })).toBeVisible()
	await expect(card).toContainText(SAVING)
	await expect(card).toContainText(RMF_SAVE)
	await expect(card).toContainText("0 of 7 done")

	const RMF_STEP = "Put up to 324,000.00 more into RMF"
	const skip = card.getByRole("button", { name: `Skip: ${RMF_STEP}` })
	await expect(skip).toBeVisible()
	await skip.click()
	await expect(card.getByRole("button", { name: "Show skipped (1)" })).toBeVisible()
	// The skipped row and its button leave the list, so focus lands on the toggle that can bring it back.
	await expect(card.getByRole("button", { name: "Show skipped (1)" })).toBeFocused()
	await expect(page.locator("[data-tax-steps-status]")).toContainText("Skipped:")
	await expect(card).not.toContainText(/more into RMF/)

	await open(page, theme)
	await expect(card.getByRole("button", { name: "Show skipped (1)" })).toBeVisible()
	await card.getByRole("button", { name: "Show skipped (1)" }).click()
	await expect(card).toContainText(/more into RMF/)
	const undo = card.getByRole("button", { name: `Undo skip: ${RMF_STEP}` })
	await expect(undo).toBeVisible()
	if (shots) await shot(page, card, `screenshots/tax-steps-${width}-${theme}-skipped.png`)
	await undo.click()
	await expect(card.getByRole("button", { name: "Hide skipped (0)" })).toBeVisible()
	await expect(card).toContainText(/more into RMF/)
	if (shots) await shot(page, card, `screenshots/tax-steps-${width}-${theme}.png`)

	const fit = await measureOverflow(page, true)
	expect(fit.tables, "tables outside a scroll box").toEqual([])
	expect(fit.scrollWidth, "the page's scroll width").toBeLessThanOrEqual(fit.innerWidth)
}
