<script lang="ts">
import type { AccountRowView } from "../../lib/view/start/accounts"
import { START_WORDS as W } from "../../lib/view/start/words"
import Money from "../ui/Money.svelte"
import StateIcon from "../ui/StateIcon.svelte"

interface Props {
	/** The open accounts the CLI's net worth read states an amount for. */
	rows: readonly AccountRowView[]
}

let { rows }: Props = $props()
</script>

<ul aria-label={W.yourAccounts} class="divide-y divide-border text-sm">
	{#each rows as row (row.id)}
		<li class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
			<span class="flex min-w-0 items-center gap-2">
				<StateIcon state="ok" label="Added" />
				<span class="min-w-0 wrap-anywhere">{row.name}</span>
			</span>
			{#if row.amount !== null}
				<Money amount={row.amount} currency={row.currency} />
			{/if}
		</li>
	{/each}
</ul>
