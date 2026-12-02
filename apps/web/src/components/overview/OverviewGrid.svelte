<script lang="ts">
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import type { OverviewView } from "../../lib/view/overview/view"
import AccountsCard from "./AccountsCard.svelte"
import AllowancesCard from "./AllowancesCard.svelte"
import ChanceCard from "./ChanceCard.svelte"
import EstateCard from "./EstateCard.svelte"
import NetWorthCard from "./NetWorthCard.svelte"
import ProjectionCard from "./ProjectionCard.svelte"
import TaxCard from "./TaxCard.svelte"
import WithdrawalsCard from "./WithdrawalsCard.svelte"

interface Props {
	view: OverviewView
}

/** The quiet cards under the focus point: two columns on a phone, and on a wide screen four, or three under the one-plan MVP, so each row is full. */
let { view }: Props = $props()
const dated = $derived(view.dated)
const wide = ONE_PLAN_MVP ? "xl:grid-cols-3" : "xl:grid-cols-4"
</script>

<section aria-labelledby="overview-summary" class="space-y-4">
	<h2 id="overview-summary" class="sr-only">Your summary</h2>
	<div data-summary-grid class="grid grid-cols-2 gap-4 {wide}">
		<NetWorthCard netWorth={view.netWorth} at={dated.at} note={dated.netWorthNote} />
		<ProjectionCard scenario={view.projection} />
		<!-- One-plan MVP: hidden while ONE_PLAN_MVP is on (web ADR 0051). -->
		{#if !ONE_PLAN_MVP}
			<ChanceCard scenario={view.chance} />
		{/if}
		<TaxCard scenario={view.tax} at={dated.at} />
		<AccountsCard
			netWorth={view.netWorth}
			at={dated.at}
			plan={dated.plan}
			balances={dated.balances}
			note={dated.accountsNote}
		/>
		<!-- One-plan MVP: hidden while ONE_PLAN_MVP is on (web ADR 0051). -->
		{#if !ONE_PLAN_MVP}
			<AllowancesCard scenario={view.allowances} />
			<WithdrawalsCard scenario={view.withdrawals} at={dated.at} />
			<EstateCard scenario={view.estate} />
		{/if}
	</div>
</section>
