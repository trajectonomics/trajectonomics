<script lang="ts">
import type { Read } from "../../lib/contract"
import type { NetWorthView } from "../../lib/view/net-worth/view"
import { type CardFigure, hasCardDetails } from "../../lib/view/overview/card-details"
import Card from "../ui/Card.svelte"
import ReadView from "../ui/ReadView.svelte"
import Totals from "../ui/Totals.svelte"
import CardDetails from "./CardDetails.svelte"

interface Props {
	netWorth: Read<NetWorthView>
	/** A viewing month, `YYYY-MM`, written under the title and added to the link; empty at the As-of month. */
	at?: string
	/** The month's words when the plan ran out, shown in place of the figure. */
	note?: string | null
}

let { netWorth, at = "", note = null }: Props = $props()
/** Each currency's total at the CLI's exact figure, and the CLI's note, both in Details. */
const figures = $derived<CardFigure[]>(
	note !== null || !netWorth.ok
		? []
		: netWorth.data.totals.map((total) => ({
				label: `Net worth in ${total.currency}`,
				value: total.amount,
				money: true,
				currency: total.currency,
				key: total.currency,
			})),
)
const notes = $derived(
	note === null && netWorth.ok && netWorth.data.note !== null ? [netWorth.data.note] : [],
)
const showDetails = $derived(hasCardDetails(figures, notes))
</script>

{#snippet exact()}
	<CardDetails {figures} {notes} />
{/snippet}

<!-- Net worth: the compact total and its As-of, with the exact figures and the CLI's note in Details. -->
<Card
	quiet
	level={3}
	title="Net worth"
	at={at}
	href={note === null && netWorth.ok ? "/net-worth/" : undefined}
	argv={note === null ? netWorth.argv : undefined}
	details={showDetails ? exact : undefined}
>
	{#if note !== null}
		<p class="text-sm text-muted-foreground">{note}</p>
	{:else}
		<ReadView read={netWorth} label="Net worth">
			{#snippet children(view)}
				<div class="space-y-1">
					<Totals totals={view.totals} className="text-lg font-semibold tracking-tight" compact />
					<p class="text-sm text-muted-foreground">As of {view.asOf}</p>
				</div>
			{/snippet}
		</ReadView>
	{/if}
</Card>
