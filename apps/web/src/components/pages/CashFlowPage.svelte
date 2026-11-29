<script lang="ts">
import { pickerJumps } from "../../lib/view/milestones/jumps"
import type { ViewingRange } from "../../lib/view/viewing-date/range"
import { viewingMonth, viewingRange } from "../../lib/view/viewing-date/range"
import CashFlowView from "../cashflow/CashFlowView.svelte"
import GranularityControl from "../cashflow/GranularityControl.svelte"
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
	/** The length of the span the page shows, `?cash=`. */
	cash: "year" | "month"
	/** Sets the length of the span in the address bar. */
	onCash: (value: "year" | "month") => unknown
	/** The month the Reporting years start in, from the viewer's setting and the Demo's rule. */
	yearStart: number
	/** Whether to say that the Demo's years start in January, whatever the viewer stored. */
	demoNote: boolean
}

/** Where a month's money came from and where it went: the diagram of the viewing month's Reporting year or month, and its lines. */
let { scenario, at, onAt, cash, onCash, yearStart, demoNote }: Props = $props()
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
		<GranularityControl value={cash} onChange={onCash} />
		<MonthPicker
			month={viewingMonth(at, range)}
			{range}
			onPick={(month) => onAt(month, range)}
			jumps={pickerJumps(snapshot, scenario)}
		/>
	{/snippet}
	{#snippet children(snapshot)}
		{@const range = viewingRange(snapshot.params)}
		{#if demoNote}
			<p class="text-sm text-muted-foreground">The demo shows years from January.</p>
		{/if}
		<CashFlowView
			names={snapshot.params.scenarios}
			projections={snapshot.reads.projections}
			{scenario}
			month={viewingMonth(at, range)}
			view={cash}
			{yearStart}
		/>
	{/snippet}
</PageShell>
