import { tick } from "svelte"

/*
 * Step Tax's focus moves: after a local problem or a picked kind the person needs a control the form has just drawn, so
 * each move waits for Svelte's DOM update first. A component renders markup and never reads the document.
 */

/** Focuses the first field a local rule found a problem in, once the form has drawn it. */
export async function focusTaxField(id: string): Promise<void> {
	await tick()
	if (typeof document !== "undefined") document.getElementById(id)?.focus()
}

/** Returns focus to the Change control of the card's row whose kind was just picked, once its list has closed. */
export async function focusTaxChange(person: string, flow: string): Promise<void> {
	await tick()
	if (typeof document !== "undefined")
		document.getElementById(`tax-change-${person}-${flow}`)?.focus()
}
