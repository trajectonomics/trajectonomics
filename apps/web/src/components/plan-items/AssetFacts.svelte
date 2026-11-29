<script lang="ts">
import { formatDate } from "../../lib/format"
import type { AssetCardView } from "../../lib/view/plan-items/asset-card"
import Money from "../ui/Money.svelte"

interface Props {
	card: AssetCardView
	currency: string
}

let { card, currency }: Props = $props()
const year = $derived(card.year)
</script>

<div class="space-y-1">
	{#if card.loan !== null && card.loan.known}
		<p>{card.loan.paidOff !== null ? `Its loan is paid off on ${formatDate(card.loan.paidOff)}.` : "Its loan is not paid off by the end of this Projection."}</p>
	{/if}
	{#if year !== null}
		<p class="text-muted-foreground">This year, {formatDate(year.from)} to {formatDate(year.to)}:</p>
		<ul class="list-inside list-disc">
			{#if year.running !== null}<li>Running costs <Money amount={year.running} {currency} /></li>{/if}
			{#if year.rent !== null}<li>Rent <Money amount={year.rent} {currency} /></li>{/if}
			{#if year.running === null && year.rent === null}<li>No running costs or rent fall in it.</li>{/if}
		</ul>
	{/if}
	{#if card.untaxed}
		<p class="text-xs">Rent and a sale are not taxed in this plan unless a Tally label is set, which this form does not set.</p>
	{/if}
</div>
