<script lang="ts">
import { focusIncomeOwner } from "../../client/start-work-focus"
import { START_WORDS as W } from "../../lib/view/start/words"
import { type IncomeDraft, typedAmount } from "../../lib/view/start/work"
import type { IncomeChange } from "../../lib/view/start/work-rows"
import { INPUT, LABEL } from "../guided/styles"

interface Props {
	/** The row as the form holds it. */
	row: IncomeDraft
	/** The row's id prefix, which names each field. */
	id: string
	/** The two adults' names, for the Whose choices. */
	holderName: string
	partnerName: string
	/** Whether the household has a partner, which the Whose field needs. */
	hasPartner: boolean
	/** Whether the form may write. */
	editable: boolean
	/** The id of the row's message, when it has one. */
	problemId: string | undefined
	onChange: (change: IncomeChange) => void
}

let { row, id, holderName, partnerName, hasPartner, editable, problemId, onChange }: Props =
	$props()
</script>

<!-- The amount, how often, whether it stops with work, and whose it is, side by side where the width allows. -->
<div class="flex flex-wrap items-start gap-3">
	<div class="min-w-32 flex-1 space-y-1.5">
		<label for="{id}-amount" class={LABEL}>{W.amountBaht}</label>
		<input
			id="{id}-amount"
			class={INPUT}
			inputmode="decimal"
			placeholder={W.amountExample}
			disabled={!editable}
			aria-describedby={problemId}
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
	<div class="space-y-1.5">
		<label for="{id}-earned" class={LABEL}>{W.stopsWhenYouStop}</label>
		<select
			id="{id}-earned"
			class={INPUT}
			disabled={!editable}
			value={row.earned ? "yes" : "no"}
			onchange={(event) => onChange({ earned: event.currentTarget.value === "yes" })}
		>
			<option value="yes">{W.yes}</option>
			<option value="no">{W.no}</option>
		</select>
	</div>
	{#if hasPartner}
		<div class="space-y-1.5">
			<label for="{id}-owner" class={LABEL}>{W.whose}</label>
			<select
				id="{id}-owner"
				class={INPUT}
				disabled={!editable}
				value={row.owner}
				onchange={(event) => {
					onChange({ owner: event.currentTarget.value as "me" | "partner" | "shared" })
					void focusIncomeOwner(id)
				}}
			>
				<option value="me">{holderName}</option>
				<option value="partner">{partnerName}</option>
				<option value="shared">{W.both}</option>
			</select>
		</div>
	{/if}
</div>
