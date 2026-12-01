<script lang="ts">
import type { AddKind } from "../../client/start-work-actions"
import { addedIncome, focusAddIncome, focusIncomeLabel } from "../../client/start-work-focus"
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import { fallbackName } from "../../lib/view/start/avatar"
import { START_WORDS as W } from "../../lib/view/start/words"
import type { IncomeDraft, Work } from "../../lib/view/start/work"
import { type IncomeChange, removeNamesOf } from "../../lib/view/start/work-rows"
import type { SetupPerson } from "../../lib/view/start/you"
import { BUTTON } from "../guided/styles"
import IncomeRow from "./IncomeRow.svelte"
import JobChoice from "./JobChoice.svelte"

interface Props {
	/** The adult this block asks about. */
	person: SetupPerson
	holderName: string
	partnerName: string
	/** Whether the household has a partner, which the Whose field needs. */
	hasPartner: boolean
	/** The rows this block lists. */
	incomes: readonly IncomeDraft[]
	problems: ReadonlyMap<string, string>
	/** What the last Next was refused with, shown under the row its `row` names. */
	refusal: SetupRefusal | null
	editable: boolean
	onJob: (work: Work) => void
	onAdd: (kind: AddKind) => void
	onIncome: (id: string, change: IncomeChange) => void
	onRemove: (id: string) => void
}

let {
	person,
	holderName,
	partnerName,
	hasPartner,
	incomes,
	problems,
	refusal,
	editable,
	onJob,
	onAdd,
	onIncome,
	onRemove,
}: Props = $props()
const id = $derived(`work-${person.id}`)
const name = $derived(person.name.trim() === "" ? fallbackName(person) : person.name.trim())
let addButton = $state<HTMLButtonElement>()

/** Each Remove button's accessible name, numbered when two rows in the block share a label. */
const removeNames = $derived(
	removeNamesOf(incomes, { holder: holderName, partner: partnerName, both: W.both }),
)

/** Adds a row, then puts the caret in its name once the block has drawn it. */
async function add(kind: AddKind): Promise<void> {
	const before = new Set(incomes.map((row) => row.id))
	onAdd(kind)
	const added = await addedIncome(before, incomes)
	if (added !== undefined) await focusIncomeLabel(added.id)
}

/** Removes a row, then hands focus to the button that can add one back. */
async function remove(rowId: string): Promise<void> {
	onRemove(rowId)
	await focusAddIncome(addButton)
}
</script>

<!-- One adult's block: their job, the incomes they own, and the ways to add another. -->
<fieldset class="space-y-4 rounded-lg border border-border p-4">
	<legend class="px-1 text-sm font-semibold">{name}</legend>
	<JobChoice {id} work={person.role === "dependent" ? undefined : person.work} {editable} onWork={onJob} />
	{#each incomes as row (row.id)}
		<IncomeRow
			{row}
			{holderName}
			{partnerName}
			{hasPartner}
			{editable}
			problem={problems.get(row.id) ?? null}
			refusal={refusal?.row === row.id ? refusal : null}
			removeName={removeNames.get(row.id) ?? W.remove}
			onChange={(change) => onIncome(row.id, change)}
			onRemove={() => void remove(row.id)}
		/>
	{/each}
	{#if editable}
		<div class="flex flex-wrap gap-2">
			<button bind:this={addButton} type="button" class={BUTTON} onclick={() => void add("other")}
				>{W.addOtherIncome}</button
			>
			<button type="button" class={BUTTON} onclick={() => void add("bonus")}>{W.addBonus}</button>
		</div>
	{/if}
</fieldset>
