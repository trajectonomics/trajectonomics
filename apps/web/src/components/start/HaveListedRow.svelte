<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { HaveListedRow } from "../../lib/view/start/have"
import { stillOwed, worthToday } from "../../lib/view/start/have-words"
import { START_WORDS as W } from "../../lib/view/start/words"
import type { SetupOwner } from "../../lib/view/start/you"
import RefusalNote from "./RefusalNote.svelte"
import SpendOwnerSelect from "./SpendOwnerSelect.svelte"

interface Props {
	row: HaveListedRow
	hasPartner: boolean
	holderName: string
	partnerName: string
	/** What the last save was refused with, when it names this Account. */
	refusal: SetupRefusal | null
	editable: boolean
	onOwner: (owner: SetupOwner) => void
}

let { row, hasPartner, holderName, partnerName, refusal, editable, onOwner }: Props = $props()
const id = $derived(`have-account-${row.id}`)
</script>

<!-- One Account already in the ledger: its CLI value, and whose it is when a partner shares the plan. -->
<li class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-2">
	<div class="min-w-0 space-y-0.5">
		<p class="wrap-anywhere text-sm font-medium">{row.name}</p>
		{#if row.amount !== null}
			<p class="text-sm text-muted-foreground">
				{row.side === "have" ? worthToday(row.amount) : stillOwed(row.amount)}
			</p>
		{/if}
		{#if refusal !== null}<RefusalNote id="{id}-problem" {refusal} />{/if}
	</div>
	{#if hasPartner}
		<SpendOwnerSelect
			id="{id}-owner"
			label="{W.whose} {row.name}"
			owner={row.owner}
			{holderName}
			{partnerName}
			{editable}
			invalid={refusal !== null}
			describedby="{id}-problem"
			onChange={onOwner}
		/>
	{/if}
</li>
