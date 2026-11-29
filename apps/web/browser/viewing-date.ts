import type { Page } from "@playwright/test"

/** The one combobox the top bar uses to set the viewing date (web ADR 0039). */
export function viewingInput(page: Page) {
	return page.locator("#viewing-date-input")
}

/** Opens the menu, with the closed month's text selected so typing replaces it. */
export async function openViewing(page: Page): Promise<void> {
	const input = viewingInput(page)
	// A pick leaves focus on the input, so a plain focus() would not fire again: leave and re-enter it.
	await input.evaluate((element: HTMLInputElement) => element.blur())
	await input.focus()
}

/** Types a month and picks it with Enter, as a keyboard reader would. */
export async function typeViewing(page: Page, text: string): Promise<void> {
	const input = viewingInput(page)
	await input.focus()
	await input.fill(text)
	await input.press("Enter")
}

/** The choices the open menu lists, or an empty list while it is closed. */
export function viewingOptions(page: Page) {
	return page.locator('[data-viewing-date] [role="option"]')
}

/** Opens the menu and clicks one named choice, without letting the input blur first. */
export async function chooseViewing(page: Page, label: string): Promise<void> {
	await openViewing(page)
	await viewingOptions(page).filter({ hasText: label }).first().click()
}

/** The year in the closed input's label, which also says "· today" on the As-of month. */
export async function shownYear(page: Page): Promise<number> {
	const value = await viewingInput(page).inputValue()
	const year = /\b(\d{4})\b/.exec(value)?.[1]
	if (year === undefined) throw new Error(`the viewing date shows no year: ${value}`)
	return Number(year)
}

/** The year after the one the closed input names, for checks that move to another year. */
export async function laterYear(page: Page): Promise<string> {
	return String((await shownYear(page)) + 1)
}
