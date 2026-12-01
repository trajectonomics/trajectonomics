<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { HaveListedRow } from "../../lib/view/start/have"
import { START_WORDS as W } from "../../lib/view/start/words"
import type { SetupOwner } from "../../lib/view/start/you"
import HaveListedRowView from "./HaveListedRow.svelte"

interface Props {
	rows: readonly HaveListedRow[]
	hasPartner: boolean
	holderName: string
	partnerName: string
	refusal: SetupRefusal | null
	editable: boolean
	onOwner: (id: string, owner: SetupOwner) => void
}

let { rows, hasPartner, holderName, partnerName, refusal, editable, onOwner }: Props = $props()
</script>

<!-- The Accounts the ledger already holds, listed first. Their values are not edited here. -->
{#if rows.length > 0}
	<section class="space-y-2">
		<h2 class="text-sm font-semibold">{W.inYourLedger}</h2>
		<ul aria-label={W.yourAccounts} class="divide-y divide-border">
			{#each rows as row (row.id)}
				<HaveListedRowView
					{row}
					{hasPartner}
					{holderName}
					{partnerName}
					refusal={refusal?.row === row.id ? refusal : null}
					editable={editable}
					onOwner={(owner) => onOwner(row.id, owner)}
				/>
			{/each}
		</ul>
	</section>
{/if}
