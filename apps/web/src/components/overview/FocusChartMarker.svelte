<script lang="ts">
import type { PlotBox } from "../../lib/view/overview/focus-chart-axis"
import { milestoneStopsOf } from "../../lib/view/overview/viewing-marker"
import type { ViewingPoint } from "../../lib/view/overview/viewing-point"
import type { Marker } from "./focus-chart-props"
import MilestoneDots from "./MilestoneDots.svelte"
import ViewingMarker from "./ViewingMarker.svelte"

interface Props {
	marker: Marker
	point: ViewingPoint
	plot: PlotBox
	width: number
	height: number
	currency: string
	hidden: boolean
}

/** The marker overlay: its rows and stops are shared with the big label so both land on the same dot. */
let { marker, point, plot, width, height, currency, hidden }: Props = $props()
/** One stop per Milestone month, so a dot and a snap share the same x even when two Milestones land together. */
const milestoneStops = $derived(milestoneStopsOf(marker.jumps, point.stops))
const milestone = $derived(
	milestoneStops.find((stop) => stop.month === marker.month)?.labels.join(", ") ?? null,
)
</script>

<MilestoneDots {milestoneStops} rows={point.rows} {plot} {width} {height} />
<ViewingMarker
	month={marker.month}
	range={marker.range}
	draft={marker.draft}
	at={marker.at}
	rows={point.rows}
	stops={point.stops}
	milestones={milestoneStops}
	{milestone}
	{plot}
	{width}
	{currency}
	{hidden}
/>
