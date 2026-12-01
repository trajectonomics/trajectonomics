<script lang="ts">
import type { DependentChange } from "../../client/start-spend-dependent"
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import { dependentName, type SpendDependentRow } from "../../lib/view/start/spend"
import { costsFor } from "../../lib/view/start/spend-words"
import { START_WORDS as W } from "../../lib/view/start/words"
import { typedAmount } from "../../lib/view/start/work"
import type { SetupPerson } from "../../lib/view/start/you"
import { INPUT, LABEL, PROBLEM } from "../guided/styles"
import RefusalNote from "./RefusalNote.svelte"
import SpendFrequency from "./SpendFrequency.svelte"
import SpendOwnerSelect from "./SpendOwnerSelect.svelte"
import SpendUntil from "./SpendUntil.svelte"

interface Props {
	row: SpendDependentRow
	person: SetupPerson
	hasPartner: boolean
	holderName: string
	partnerName: string
	editable: boolean
	problem: string | null
	refusal: SetupRefusal | null
	onChange: (change: DependentChange) => void
}

let {
	row,
	person,
	hasPartner,
	holderName,
	partnerName,
	editable,
	problem,
	refusal,
	onChange,
}: Props = $props()
const id = $derived(`spend-dep-${person.id}`)
const name = $derived(dependentName(person))
const described = $derived(refusal !== null || problem !== null ? `${id}-problem` : undefined)
const age = $derived("age" in row.until ? row.until.age : null)
</script>

<!-- One dependent's cost: what the household pays, how often, who pays it, and when it stops. -->
<fieldset class="space-y-3 rounded-lg border border-border p-3">
	<legend class="sr-only">{name}</legend>
	<div class="flex flex-wrap items-start gap-3">
		<div class="min-w-32 flex-1 space-y-1.5">
			<label for="{id}-amount" class={LABEL}>{costsFor(name)}</label>
			<input
				id="{id}-amount"
				class={INPUT}
				inputmode="decimal"
				placeholder={W.amountExample}
				disabled={!editable}
				aria-describedby={described}
				value={row.amount}
				oninput={(event) => onChange({ amount: typedAmount(event.currentTarget.value) })}
			/>
		</div>
		<SpendFrequency
			id="{id}-frequency"
			label={W.howOften}
			frequency={row.frequency}
			{editable}
			onChange={(frequency) => onChange({ frequency })}
		/>
		{#if hasPartner}
			<SpendOwnerSelect
				id="{id}-owner"
				label="{W.paidBy} {name}"
				owner={row.owner}
				{holderName}
				{partnerName}
				{editable}
				onChange={(owner) => onChange({ owner })}
			/>
		{/if}
		<SpendUntil
			id="{id}-age"
			label="{W.until} {name}"
			{age}
			{editable}
			onChange={(value) => onChange({ age: value })}
		/>
	</div>
	{#if refusal !== null}
		<RefusalNote id="{id}-problem" {refusal} />
	{:else if problem !== null}
		<p id="{id}-problem" role="alert" class={PROBLEM}>{problem}</p>
	{/if}
</fieldset>
