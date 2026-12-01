<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { HaveRow } from "../../lib/view/start/have"
import { tileOf } from "../../lib/view/start/tiles"
import { START_WORDS as W } from "../../lib/view/start/words"
import { BUTTON, INPUT, LABEL } from "../guided/styles"
import AccountValueField from "./AccountValueField.svelte"
import SpendOwnerSelect from "./SpendOwnerSelect.svelte"

interface Props {
	row: HaveRow
	hasPartner: boolean
	holderName: string
	partnerName: string
	/** The row message a local rule or the CLI left, or null. */
	problem: string | null
	refusal: SetupRefusal | null
	editable: boolean
	/** The Remove button's accessible name, which names the row and its owner. */
	removeName: string
	onChange: (change: { name?: string; value?: string; owner?: HaveRow["owner"] }) => void
	onRemove: () => void
}

let {
	row,
	hasPartner,
	holderName,
	partnerName,
	problem,
	refusal,
	editable,
	removeName,
	onChange,
	onRemove,
}: Props = $props()
const tile = $derived(tileOf(row.tile))
const described = $derived(
	problem !== null || refusal !== null ? `${row.key}-value-problem` : undefined,
)
</script>

<!-- One Account a person adds: its name, its value from the tile's side, whose it is, and the way to remove it. -->
<div class="space-y-3 rounded-lg border border-border p-3">
	<div class="space-y-1.5">
		<label for="{row.key}-name" class={LABEL}>{W.name}</label>
		<input
			id="{row.key}-name"
			class={INPUT}
			maxlength="80"
			autocomplete="off"
			disabled={!editable}
			aria-invalid={described === undefined ? undefined : "true"}
			aria-describedby={described}
			value={row.name}
			oninput={(event) => onChange({ name: event.currentTarget.value })}
		/>
	</div>
	<AccountValueField
		id={row.key}
		{tile}
		value={row.value}
		{problem}
		{refusal}
		editable={editable}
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
</div>
