<script lang="ts">
import type { PlotBox } from "../../lib/view/overview/focus-chart-axis"
import type { ViewingPoint } from "../../lib/view/overview/viewing-point"
import type { Marker } from "./focus-chart-props"
import ViewingMarker from "./ViewingMarker.svelte"

interface Props {
	marker: Marker
	point: ViewingPoint
	plot: PlotBox
	width: number
	currency: string
	hidden: boolean
}

/** The marker overlay: its rows and stops are shared with the big label so both land on the same dot. */
let { marker, point, plot, width, currency, hidden }: Props = $props()
</script>

<ViewingMarker
	month={marker.month}
	range={marker.range}
	draft={marker.draft}
	at={marker.at}
	rows={point.rows}
	stops={point.stops}
	{plot}
	{width}
	{currency}
	{hidden}
/>
