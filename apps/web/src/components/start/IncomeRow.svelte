<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import { START_WORDS as W } from "../../lib/view/start/words"
import type { IncomeDraft } from "../../lib/view/start/work"
import type { IncomeChange } from "../../lib/view/start/work-rows"
import { BUTTON, INPUT, LABEL, PROBLEM } from "../guided/styles"
import IncomeFields from "./IncomeFields.svelte"
import RefusalNote from "./RefusalNote.svelte"

interface Props {
	/** The row as the form holds it. */
	row: IncomeDraft
	/** The two adults' names, for the Whose choices. */
	holderName: string
	partnerName: string
	/** Whether the household has a partner, which the Whose field needs. */
	hasPartner: boolean
	/** Whether the form may write. */
	editable: boolean
	/** The row's message an empty or zero amount left, or null. */
	problem: string | null
	/** What the last Next was refused with when it names this row. */
	refusal: SetupRefusal | null
	/** The Remove button's accessible name, which names the row and its owner. */
	removeName: string
	onChange: (change: IncomeChange) => void
	onRemove: () => void
}

let {
	row,
	holderName,
	partnerName,
	hasPartner,
	editable,
	problem,
	refusal,
	removeName,
	onChange,
	onRemove,
}: Props = $props()
const id = $derived(`work-${row.id}`)
const described = $derived(refusal !== null || problem !== null ? `${id}-problem` : undefined)
</script>

<!-- One income: its name, its fields, its problem, and the way to remove it. -->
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
	<IncomeFields
		{row}
		{id}
		{holderName}
		{partnerName}
		{hasPartner}
		{editable}
		problemId={described}
		{onChange}
	/>
	{#if refusal !== null}
		<RefusalNote id="{id}-problem" {refusal} />
	{:else if problem !== null}
		<p id="{id}-problem" role="alert" class={PROBLEM}>{problem}</p>
	{/if}
	<button type="button" class={BUTTON} disabled={!editable} aria-label={removeName} onclick={onRemove}>
		{W.remove}
	</button>
</div>
