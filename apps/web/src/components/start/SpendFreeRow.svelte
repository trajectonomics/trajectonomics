<script lang="ts">
import type { FreeChange } from "../../client/start-spend-actions"
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { SpendFreeRow } from "../../lib/view/start/spend"
import { START_WORDS as W } from "../../lib/view/start/words"
import { typedAmount } from "../../lib/view/start/work"
import { BUTTON, INPUT, LABEL, PROBLEM } from "../guided/styles"
import RefusalNote from "./RefusalNote.svelte"
import SpendOwnerSelect from "./SpendOwnerSelect.svelte"

interface Props {
	row: SpendFreeRow
	hasPartner: boolean
	holderName: string
	partnerName: string
	editable: boolean
	problem: string | null
	refusal: SetupRefusal | null
	/** The Remove button's accessible name, which names the row and its owner. */
	removeName: string
	onChange: (change: FreeChange) => void
	onRemove: () => void
}

let {
	row,
	hasPartner,
	holderName,
	partnerName,
	editable,
	problem,
	refusal,
	removeName,
	onChange,
	onRemove,
}: Props = $props()
const id = $derived(`spend-${row.id}`)
const described = $derived(refusal !== null || problem !== null ? `${id}-problem` : undefined)
</script>

<div class="space-y-3 rounded-lg border border-border p-3">
	<div class="space-y-1.5">
		<label for="{id}-label" class={LABEL}>{W.whatIsIt}</label>
		<input
			id="{id}-label"
			class={INPUT}
			maxlength="80"
			disabled={!editable}
			aria-describedby={described}
			value={row.label}
			oninput={(event) => onChange({ label: event.currentTarget.value })}
		/>
	</div>
	<div class="flex flex-wrap items-start gap-3">
		<div class="min-w-32 flex-1 space-y-1.5">
			<label for="{id}-amount" class={LABEL}>{W.amountBaht}</label>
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
		<div class="space-y-1.5">
			<label for="{id}-frequency" class={LABEL}>{W.howOften}</label>
			<select
				id="{id}-frequency"
				class={INPUT}
				disabled={!editable}
				value={row.frequency}
				onchange={(event) =>
					onChange({ frequency: event.currentTarget.value as "monthly" | "annual" })}
			>
				<option value="monthly">{W.aMonth}</option>
				<option value="annual">{W.aYear}</option>
			</select>
		</div>
		{#if hasPartner}
			<SpendOwnerSelect
				id="{id}-owner"
				label={W.whose}
				owner={row.owner}
				{holderName}
				{partnerName}
				{editable}
				onChange={(owner) => onChange({ owner })}
			/>
		{/if}
	</div>
	{#if refusal !== null}
		<RefusalNote id="{id}-problem" {refusal} />
	{:else if problem !== null}
		<p id="{id}-problem" role="alert" class={PROBLEM}>{problem}</p>
	{/if}
	<button type="button" class={BUTTON} disabled={!editable} aria-label={removeName} onclick={onRemove}>
		{W.remove}
	</button>
</div>
