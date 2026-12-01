<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { HaveRow, HaveRowProblems } from "../../lib/view/start/have"
import { tileOf } from "../../lib/view/start/tiles"
import { START_WORDS as W } from "../../lib/view/start/words"
import { BUTTON, INPUT, LABEL } from "../guided/styles"
import AccountValueField from "./AccountValueField.svelte"
import FieldProblem from "./FieldProblem.svelte"
import SpendOwnerSelect from "./SpendOwnerSelect.svelte"

interface Props {
	row: HaveRow
	/** The row's place, which names it while its Name is empty. */
	number: number
	hasPartner: boolean
	holderName: string
	partnerName: string
	/** The row messages a local rule left, at the field that broke it. */
	problems: HaveRowProblems
	refusal: SetupRefusal | null
	editable: boolean
	/** The Remove button's accessible name, which names the row and its owner. */
	removeName: string
	onChange: (change: { name?: string; value?: string; owner?: HaveRow["owner"] }) => void
	onRemove: () => void
}

let {
	row,
	number,
	hasPartner,
	holderName,
	partnerName,
	problems,
	refusal,
	editable,
	removeName,
	onChange,
	onRemove,
}: Props = $props()
const tile = $derived(tileOf(row.tile))
const legend = $derived(row.name.trim() === "" ? `${W.newAccount} ${number}` : row.name.trim())
const nameProblem = $derived(problems.name ?? null)
const nameRefusal = $derived(refusal !== null && refusal.field === "name" ? refusal : null)
const valueRefusal = $derived(refusal !== null && refusal.field === "value" ? refusal : null)
const nameInvalid = $derived(nameProblem !== null || nameRefusal !== null)
</script>

<!-- One Account a person adds: its name, its value from the tile's side, whose it is, and the way to remove it. -->
<fieldset class="space-y-3 rounded-lg border border-border p-3">
	<legend class="sr-only">{legend}</legend>
	<div class="space-y-1.5">
		<label for="{row.key}-name" class={LABEL}>{W.name}</label>
		<input
			id="{row.key}-name"
			class={INPUT}
			maxlength="80"
			autocomplete="off"
			disabled={!editable}
			aria-invalid={nameInvalid ? "true" : undefined}
			aria-describedby={nameInvalid ? `${row.key}-name-problem` : undefined}
			value={row.name}
			oninput={(event) => onChange({ name: event.currentTarget.value })}
		/>
		<FieldProblem id="{row.key}-name-problem" problem={nameProblem} refusal={nameRefusal} />
	</div>
	<AccountValueField
		id={row.key}
		{tile}
		value={row.value}
		problem={problems.value ?? null}
		refusal={valueRefusal}
		hint={row.placeholder === true && row.value.trim() === "" ? W.leaveEmptyToSkip : null}
		{editable}
		onValue={(value) => onChange({ value })}
	/>
	{#if hasPartner}
		<SpendOwnerSelect
			id="{row.key}-owner"
			label="{W.whose} {row.name.trim() === "" ? W.accountWord : row.name.trim()}"
			owner={row.owner}
			{holderName}
			{partnerName}
			{editable}
			onChange={(owner) => onChange({ owner })}
		/>
	{/if}
	<button type="button" class={BUTTON} disabled={!editable} aria-label={removeName} onclick={onRemove}>
		{W.remove}
	</button>
</fieldset>
