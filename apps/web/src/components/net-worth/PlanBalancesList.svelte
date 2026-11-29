<script lang="ts">
import { planAssetSegments } from "../../lib/view/net-worth/composition"
import type { PlanBalances } from "../../lib/view/net-worth/plan-balances"
import { planBalancesSentence } from "../../lib/view/net-worth/words"
import CompositionBar from "../chart/CompositionBar.svelte"
import Money from "../ui/Money.svelte"

interface Props {
	balances: PlanBalances
	/** The viewing month the person chose, `YYYY-MM`. */
	month: string
	/** The plan whose projection states these values. */
	plan: string
}

let { balances, month, plan }: Props = $props()
const segments = $derived(planAssetSegments(balances.assets))
</script>

<!-- A future month's Accounts: the rows the plan states at its year end, never a sum (web ADR 0038). -->
<section class="space-y-6" data-plan-balances>
	<p class="text-sm text-muted-foreground">
		{planBalancesSentence(balances.date, month, plan)}
	</p>
	{#if segments.length > 0}
		<CompositionBar
			label={`Assets by account, ${balances.currency}`}
			{segments}
			currency={balances.currency}
		/>
	{/if}
	<div class="grid gap-6 sm:grid-cols-2">
		<section aria-labelledby="plan-assets-title" class="space-y-2">
			<h3 id="plan-assets-title" class="text-base font-semibold">Assets</h3>
			{#if balances.assets.length === 0}
				<p class="text-sm text-muted-foreground">No asset accounts at this plan-year end.</p>
			{:else}
				<ul class="divide-y divide-border text-sm">
					{#each balances.assets as asset (asset.id)}
						<li class="flex items-center justify-between gap-3 py-2">
							<span class="min-w-0 truncate">{asset.name}</span>
							<span class="shrink-0">
								<Money amount={asset.amount} currency={balances.currency} />
							</span>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
		<section aria-labelledby="plan-debts-title" class="space-y-2">
			<h3 id="plan-debts-title" class="text-base font-semibold">Debts</h3>
			{#if balances.debts.length === 0}
				<p class="text-sm text-muted-foreground">No debt accounts at this plan-year end.</p>
			{:else}
				<ul class="divide-y divide-border text-sm">
					{#each balances.debts as debt (debt.id)}
						<li class="flex items-center justify-between gap-3 py-2">
							<span class="min-w-0 truncate">{debt.name}</span>
							<span class="shrink-0">
								<Money amount={debt.amount} currency={balances.currency} />
							</span>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</div>
</section>
