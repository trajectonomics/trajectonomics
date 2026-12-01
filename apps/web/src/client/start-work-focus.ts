import { tick } from "svelte"

/*
 * Step Work's focus moves: after an Add or a Remove the person needs the control the form has just drawn, so each
 * move waits for Svelte's DOM update first. A component renders markup and never reads the document, so they live here.
 */

/** Puts the caret in a new income row's name once the form has drawn it. */
export async function focusIncomeLabel(id: string): Promise<void> {
	await tick()
	document.getElementById(`work-${id}-label`)?.focus()
}

/** Puts focus back on the block's Add button once the form has drawn the rows without the removed one. */
export async function focusAddIncome(button: HTMLButtonElement | undefined): Promise<void> {
	await tick()
	button?.focus()
}

/** Keeps focus on a row's Whose select once Whose has moved the row to the other block. */
export async function focusIncomeOwner(id: string): Promise<void> {
	await tick()
	document.getElementById(`${id}-owner`)?.focus()
}

/** The income the list has just drawn that was not in it before, once Svelte has drawn the new rows. */
export async function addedIncome<T extends { readonly id: string }>(
	before: ReadonlySet<string>,
	rows: readonly T[],
): Promise<T | undefined> {
	await tick()
	return rows.find((row) => !before.has(row.id))
}
