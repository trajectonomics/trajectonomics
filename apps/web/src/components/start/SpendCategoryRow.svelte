<script lang="ts">
import type { CategoryChange } from "../../client/start-spend-actions"
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { SpendCategoryRow } from "../../lib/view/start/spend"
import { START_WORDS as W } from "../../lib/view/start/words"
import { typedAmount } from "../../lib/view/start/work"
import { INPUT, LABEL, PROBLEM } from "../guided/styles"
import RefusalNote from "./RefusalNote.svelte"
import SpendOwnerSelect from "./SpendOwnerSelect.svelte"

interface Props {
	/** The field id prefix, which names the amount and the Whose select. */
	id: string
	row: SpendCategoryRow
	hasPartner: boolean
	holderName: string
	partnerName: string
	problem: string | null
	refusal: SetupRefusal | null
	editable: boolean
	onChange: (change: CategoryChange) => void
}

let { id, row, hasPartner, holderName, partnerName, problem, refusal, editable, onChange }: Props =
	$props()
const described = $derived(refusal !== null || problem !== null ? `${id}-problem` : undefined)
</script>

<!-- One category: its monthly amount, whose it is, and the message it may carry. -->
<div class="space-y-1.5">
	<label for="{id}-amount" class={LABEL}>{row.name}</label>
	<div class="flex flex-wrap items-start gap-3">
		<div class="min-w-32 flex-1">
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
		{#if hasPartner}
			<SpendOwnerSelect
				id="{id}-owner"
				label="{W.whose} {row.name}"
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
</div>
