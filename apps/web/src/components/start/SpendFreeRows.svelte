<script lang="ts">
import type { FreeChange } from "../../client/start-spend-actions"
import { focusAddFree, focusFreeLabel } from "../../client/start-spend-focus"
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { SpendFreeRow } from "../../lib/view/start/spend"
import { removeCostName } from "../../lib/view/start/spend-words"
import { START_WORDS as W } from "../../lib/view/start/words"
import { BUTTON } from "../guided/styles"
import SpendFreeRowView from "./SpendFreeRow.svelte"

interface Props {
	rows: readonly SpendFreeRow[]
	hasPartner: boolean
	holderName: string
	partnerName: string
	problems: ReadonlyMap<string, string>
	refusal: SetupRefusal | null
	editable: boolean
	onAddFree: () => `out-${number}`
	onFree: (id: string, change: FreeChange) => void
	onRemoveFree: (id: string) => void
}

let {
	rows,
	hasPartner,
	holderName,
	partnerName,
	problems,
	refusal,
	editable,
	onAddFree,
	onFree,
	onRemoveFree,
}: Props = $props()
let addButton = $state<HTMLButtonElement>()

/** The adult a row's owner names, for its Remove button. */
function ownerName(owner: SpendFreeRow["owner"]): string {
	if (owner === "partner") return partnerName
	return owner === "shared" ? W.shared : holderName
}

/** Adds a row, then puts the caret in its name once the form has drawn it. */
async function add(): Promise<void> {
	await focusFreeLabel(onAddFree())
}

/** Removes a row, then hands focus to the button that can add one back. */
async function remove(id: string): Promise<void> {
	onRemoveFree(id)
	await focusAddFree(addButton)
}
</script>

<!-- The costs the person named beyond the categories. -->
<div class="space-y-4">
	{#each rows as row (row.id)}
		<SpendFreeRowView
			{row}
			{hasPartner}
			{holderName}
			{partnerName}
			{editable}
			problem={problems.get(row.id) ?? null}
			refusal={refusal?.row === row.id ? refusal : null}
			removeName={removeCostName(row.label, ownerName(row.owner))}
			onChange={(change) => onFree(row.id, change)}
			onRemove={() => void remove(row.id)}
		/>
	{/each}
	{#if editable}
		<button bind:this={addButton} type="button" class={BUTTON} onclick={() => void add()}
			>{W.addSomething}</button
		>
	{/if}
</div>
