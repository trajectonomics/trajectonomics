<script lang="ts">
import type { ViewingDraft } from "../../client/viewing-date.svelte.js"
import type { Jump } from "../../lib/view/milestones/jumps"
import type { FocusView } from "../../lib/view/overview/focus"
import { type FocusLine, type PlotBox } from "../../lib/view/overview/focus-chart-axis"
import { lineRows } from "../../lib/view/overview/focus-chart-paths"
import { markerDate, markerStops } from "../../lib/view/overview/viewing-marker"
import type { ViewingRange } from "../../lib/view/viewing-date/range"
import type { NetWorthAt } from "../../lib/view/viewing-date/rows"
import MilestoneDots from "./MilestoneDots.svelte"
import ViewingMarker from "./ViewingMarker.svelte"

interface Props {
	focus: FocusView
	line: FocusLine
	month: string
	range: ViewingRange
	draft: ViewingDraft
	at: NetWorthAt
	jumps: readonly Jump[]
	plot: PlotBox
	width: number
	height: number
	endDate: string | null
	currency: string
	hidden: boolean
}

let {
	focus,
	line,
	month,
	range,
	draft,
	at,
	jumps,
	plot,
	width,
	height,
	endDate,
	currency,
	hidden,
}: Props = $props()
const rows = $derived(lineRows(line))
/** One stop per month of the range, on the date axis the line draws. */
const stops = $derived(
	focus.kind === "setup"
		? []
		: markerStops(range, (m) => markerDate(m, range, rows), rows, endDate, plot),
)
/** Only Milestones the line draws a stop for, so a dot and a snap share the same x. */
const milestoneStops = $derived(
	jumps.flatMap((jump) => {
		const stop = stops.find((one) => one.month === jump.month)
		return stop === undefined ? [] : [stop]
	}),
)
const milestone = $derived(jumps.find((jump) => jump.month === month)?.label ?? null)
</script>

<MilestoneDots {milestoneStops} {rows} {plot} {width} {height} />
<ViewingMarker
	{month}
	{range}
	{draft}
	{at}
	{rows}
	{stops}
	milestones={milestoneStops}
	{milestone}
	{plot}
	{width}
	{currency}
	{hidden}
/>
