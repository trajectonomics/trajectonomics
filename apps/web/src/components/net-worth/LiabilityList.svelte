<script lang="ts">
import type { AmountRow } from "../../lib/contract"
import AccountName from "../ui/AccountName.svelte"
import DirectedMoney from "../ui/DirectedMoney.svelte"

interface Props {
	rows: readonly AmountRow[]
	/** A card's short form of each amount, truncated toward zero; the exact figure stays in its title. */
	compact?: boolean
}

let { rows, compact = false }: Props = $props()
</script>

<!-- The liability accounts, each read by its sign: a negative state is what you owe, a positive one what is owed to you. The ledger's signed figure stays in the title. The chart's last colour marks a debt, so a debt reads apart from the asset bar above it. -->
<div class="space-y-2">
	{#if rows.length === 0}
		<p class="text-sm text-muted-foreground">No liability accounts.</p>
	{:else}
		<ul class="divide-y divide-border text-sm">
			{#each rows as row (`${row.account.id}:${row.currency}`)}
				<li class="flex items-center justify-between gap-3 py-2">
					<span class="flex min-w-0 items-center gap-2">
						<span aria-hidden="true" class="size-3 shrink-0 rounded-sm bg-chart-5"></span>
						<span class="min-w-0 truncate"
							><AccountName id={row.account.id} name={row.account.name} /></span
						>
					</span>
					<span class="shrink-0">
						<DirectedMoney amount={row.amount} currency={row.currency} kind="owed" {compact} />
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</div>
