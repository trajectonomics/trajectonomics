<script lang="ts">
import type { PlotBox } from "../../lib/view/overview/focus-chart-axis"
import type { ViewingPoint } from "../../lib/view/overview/viewing-point"
import FocusChartMarker from "./FocusChartMarker.svelte"
import type { Marker } from "./focus-chart-props"
import MilestoneChips from "./MilestoneChips.svelte"

interface Props {
	marker: Marker
	point: ViewingPoint
	plot: PlotBox
	width: number
	height: number
	currency: string
	hidden: boolean
}

let { marker, point, plot, width, height, currency, hidden }: Props = $props()
</script>

<!-- The marker and its Milestones sit over the chart, so the rule and the dots share one date axis. -->
<FocusChartMarker {marker} {point} {plot} {width} {height} {currency} {hidden} />
{#if marker.chips.length > 0}
	<MilestoneChips
		jumps={marker.chips}
		month={marker.month}
		range={marker.range}
		draft={marker.draft}
	/>
{/if}
