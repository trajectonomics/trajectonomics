import { tick } from "svelte"

/*
 * Step Spending's focus moves: after an Add or a Remove the person needs the control the form has just drawn, so each
 * move waits for Svelte's DOM update first. A component renders markup and never reads the document, so they live here.
 */

/** Puts the caret in a new free row's name once the form has drawn it. */
export async function focusFreeLabel(id: string): Promise<void> {
	await tick()
	document.getElementById(`spend-${id}-label`)?.focus()
}

/** Puts focus back on the Add button once the form has drawn the rows without the removed one. */
export async function focusAddFree(button: HTMLButtonElement | undefined): Promise<void> {
	await tick()
	button?.focus()
}
