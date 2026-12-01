import { tick } from "svelte"

/*
 * Step You's focus moves: after an Add or a Remove the person needs the control the form has just drawn, so each move
 * waits for Svelte's DOM update first. A component renders markup and never reads the document, so the moves live here.
 */

/** Puts the caret in a person's Name once the form has drawn them. */
export async function focusPersonName(id: string): Promise<void> {
	await tick()
	document.getElementById(`you-${id}-name`)?.focus()
}

/** Puts focus back on the Add-someone button once the form has drawn the list without the person removed. */
export async function focusAddButton(button: HTMLButtonElement | undefined): Promise<void> {
	await tick()
	button?.focus()
}

/** The person the list has just drawn that was not in it before, once Svelte has drawn the new people. */
export async function addedPerson<T extends { readonly id: string }>(
	before: ReadonlySet<string>,
	people: readonly T[],
): Promise<T | undefined> {
	await tick()
	return people.find((person) => !before.has(person.id))
}
