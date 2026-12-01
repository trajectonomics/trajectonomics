<script lang="ts">
import type { HaveChange } from "../../client/start-have-actions"
import { addHaveRowAndFocus, removeHaveRowAndFocus } from "../../client/start-have-focus"
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { HaveRow, HaveRowProblems } from "../../lib/view/start/have"
import { removeAccountName } from "../../lib/view/start/have-words"
import { type TileId } from "../../lib/view/start/tiles"
import { START_WORDS as W } from "../../lib/view/start/words"
import type { SetupOwner } from "../../lib/view/start/you"
import { BUTTON } from "../guided/styles"
import HaveRowView from "./HaveRow.svelte"
import TileGroups from "./TileGroups.svelte"

interface Props {
	rows: readonly HaveRow[]
	hasPartner: boolean
	holderName: string
	partnerName: string
	problems: ReadonlyMap<string, HaveRowProblems>
	refusal: SetupRefusal | null
	editable: boolean
	onAdd: (tile: TileId) => string
	onRow: (key: string, change: HaveChange) => void
	onRemove: (key: string) => void
}

let {
	rows,
	hasPartner,
	holderName,
	partnerName,
	problems,
	refusal,
	editable,
	onAdd,
	onRow,
	onRemove,
}: Props = $props()
let adding = $state(false)
let addButton = $state<HTMLButtonElement>()

/** The adult a row's owner names, for its Remove button. */
function ownerName(owner: SetupOwner): string {
	if (owner === "partner") return partnerName
	return owner === "shared" ? W.shared : holderName
}

/** Adds a row from the chosen tile, closes the picker, then puts the caret in the new row's name. */
async function add(tile: TileId): Promise<void> {
	adding = false
	await addHaveRowAndFocus(tile, onAdd)
}

/** Removes a row, then hands focus to the button that can add one back. */
async function remove(key: string): Promise<void> {
	await removeHaveRowAndFocus(key, onRemove, addButton)
}
</script>

<!-- The Accounts a person adds: a row each, and the tiles behind + Add. -->
<div class="space-y-4">
	{#each rows as row, index (row.key)}
		<HaveRowView
			{row}
			number={index + 1}
			{hasPartner}
			{holderName}
			{partnerName}
			problems={problems.get(row.key) ?? {}}
			refusal={refusal?.row === row.key ? refusal : null}
			{editable}
			removeName={removeAccountName(row.name, ownerName(row.owner))}
			onChange={(change) => onRow(row.key, change)}
			onRemove={() => void remove(row.key)}
		/>
	{/each}
	{#if editable}
		<button
			bind:this={addButton}
			type="button"
			class={BUTTON}
			aria-expanded={adding}
			onclick={() => (adding = !adding)}
		>
			{W.addAnother}
		</button>
	{/if}
	{#if adding}
		<TileGroups onChoose={(id: TileId) => void add(id)} />
	{/if}
</div>
