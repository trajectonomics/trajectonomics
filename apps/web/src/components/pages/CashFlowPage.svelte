<script lang="ts">
import type { ViewingRange } from "../../lib/view/viewing-date/range"
import { viewingMonth, viewingRange } from "../../lib/view/viewing-date/range"
import CashFlowView from "../cashflow/CashFlowView.svelte"
import MonthPicker from "../ui/MonthPicker.svelte"
import PageShell from "../ui/PageShell.svelte"
import SiteLink from "../ui/SiteLink.svelte"

interface Props {
	/** The Scenario the plan switcher shows. */
	scenario: string
	/** The viewing month the address bar asks for, `?at=`, read by the route file. */
	at: string
	/** Sets the viewing month in the address bar, clamped to the range the Snapshot allows. */
	onAt: (month: string, range: ViewingRange) => unknown
}

/** Where a month's money came from and where it went: a flow diagram of its Annual roll-up, and its lines. */
let { scenario, at, onAt }: Props = $props()
</script>

<PageShell
	title="Cash flow"
>
	{#snippet actions()}
		<SiteLink
			href="/routing/"
			class="whitespace-nowrap text-sm text-accent underline-offset-4 hover:underline"
		>
			Where money goes →
		</SiteLink>
	{/snippet}
	{#snippet viewing(snapshot)}
		{@const range = viewingRange(snapshot.params)}
		<MonthPicker month={viewingMonth(at, range)} {range} onPick={(month) => onAt(month, range)} />
	{/snippet}
	{#snippet children(snapshot)}
		{@const range = viewingRange(snapshot.params)}
		<CashFlowView
			names={snapshot.params.scenarios}
			projections={snapshot.reads.projections}
			{scenario}
			month={viewingMonth(at, range)}
		/>
	{/snippet}
</PageShell>
