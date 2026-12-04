<script lang="ts">
import type { Read } from "../../lib/contract"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import type { PlanBalances } from "../../lib/view/net-worth/plan-balances"
import type { NetWorthView } from "../../lib/view/net-worth/view"
import { type CardFigure, hasCardDetails } from "../../lib/view/overview/card-details"
import CompositionBars from "../net-worth/CompositionBars.svelte"
import LiabilityList from "../net-worth/LiabilityList.svelte"
import PlanBalancesList from "../net-worth/PlanBalancesList.svelte"
import Card from "../ui/Card.svelte"
import ReadView from "../ui/ReadView.svelte"
import CardDetails from "./CardDetails.svelte"

interface Props {
	netWorth: Read<NetWorthView>
	/** A viewing month, `YYYY-MM`, written under the title and added to the link; empty at the As-of month. */
	at?: string
	/** The plan whose future month-end accounts the CLI states. */
	plan?: string
	/** A future month's plan-year-end accounts, when the projection states them. */
	balances?: PlanBalances | null
	/** The one line shown where the month has no accounts, such as after a run-out. */
	note?: string | null
}

let { netWorth, at = "", plan = "", balances = null, note = null }: Props = $props()
/** Every account's exact ledger figure, the loans too, and the CLI's note, in Details. */
const figures = $derived.by<CardFigure[]>(() => {
	if (note !== null) return []
	if (balances !== null) {
		const currency = balances.currency
		return [...balances.assets, ...balances.debts].map((one) => ({
			label: one.name,
			value: one.amount,
			money: true,
			currency,
			key: `${one.id}:${currency}`,
		}))
	}
	return netWorth.ok
		? netWorth.data.rows.map((row) => ({
				label: row.account.name,
				value: row.amount,
				money: true,
				currency: row.currency,
				key: `${row.account.id}:${row.currency}`,
			}))
		: []
})
const notes = $derived(
	note === null && balances === null && netWorth.ok && netWorth.data.note !== null
		? [netWorth.data.note]
		: [],
)
const showDetails = $derived(hasCardDetails(figures, notes))
</script>

{#snippet exact()}
	<CardDetails {figures} {notes} />
{/snippet}

<!-- Accounts: the assets as a share bar and legend rows, and the loans under it, every amount compact. -->
<Card
	quiet
	level={3}
	className={ONE_PLAN_MVP ? "col-span-2 xl:col-span-full" : "col-span-2"}
	title="Accounts"
	{at}
	href={netWorth.ok ? "/assets-and-debts/" : undefined}
	argv={note === null ? netWorth.argv : undefined}
	details={showDetails ? exact : undefined}
>
	{#if note !== null}
		<p class="text-sm text-muted-foreground">{note}</p>
	{:else if balances !== null}
		<PlanBalancesList {balances} month={at} {plan} />
	{:else}
		<ReadView read={netWorth} label="Net worth">
			{#snippet children(view)}
				<div class="grid gap-5 md:grid-cols-2">
					<CompositionBars bars={view.bars} compact />
					<LiabilityList rows={view.liabilities} compact />
				</div>
			{/snippet}
		</ReadView>
	{/if}
</Card>
