<script lang="ts">
import type { ViewingDraft } from "../../client/viewing-date.svelte.js"
import type { Jump } from "../../lib/view/milestones/jumps"
import type { FocusView } from "../../lib/view/overview/focus"
import type { FocusLine, PlotBox } from "../../lib/view/overview/focus-chart-axis"
import type { ViewingRange } from "../../lib/view/viewing-date/range"
import type { NetWorthAt } from "../../lib/view/viewing-date/rows"
import FocusChartMarker from "./FocusChartMarker.svelte"
import MilestoneChips from "./MilestoneChips.svelte"

interface Marker {
	month: string
	range: ViewingRange
	draft: ViewingDraft
	at: NetWorthAt
	jumps: readonly Jump[]
}

interface Props {
	focus: FocusView
	line: FocusLine
	marker: Marker
	plot: PlotBox
	width: number
	height: number
	endDate: string | null
	currency: string
	hidden: boolean
}

let { focus, line, marker, plot, width, height, endDate, currency, hidden }: Props = $props()
</script>

<!-- The marker and its Milestones sit over the chart, so the rule and the dots share one date axis. -->
<FocusChartMarker
	{focus}
	{line}
	month={marker.month}
	range={marker.range}
	draft={marker.draft}
	at={marker.at}
	jumps={marker.jumps}
	{plot}
	{width}
	{height}
	{endDate}
	{currency}
	{hidden}
/>
{#if marker.jumps.length > 0}
	<MilestoneChips
		jumps={marker.jumps}
		month={marker.month}
		range={marker.range}
		draft={marker.draft}
	/>
{/if}
