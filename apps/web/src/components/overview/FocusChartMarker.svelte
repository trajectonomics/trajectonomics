<script lang="ts">
import type { ViewingDraft } from "../../client/viewing-date.svelte.js"
import type { FocusView } from "../../lib/view/overview/focus"
import { type FocusLine, type PlotBox } from "../../lib/view/overview/focus-chart-axis"
import { lineRows } from "../../lib/view/overview/focus-chart-paths"
import { markerDate, markerStops } from "../../lib/view/overview/viewing-marker"
import type { ViewingRange } from "../../lib/view/viewing-date/range"
import type { NetWorthAt } from "../../lib/view/viewing-date/rows"
import ViewingMarker from "./ViewingMarker.svelte"

interface Props {
	focus: FocusView
	line: FocusLine
	month: string
	range: ViewingRange
	draft: ViewingDraft
	at: NetWorthAt
	plot: PlotBox
	width: number
	endDate: string | null
	currency: string
	hidden: boolean
}

let { focus, line, month, range, draft, at, plot, width, endDate, currency, hidden }: Props =
	$props()
const rows = $derived(lineRows(line))
/** One stop per month of the range, on the date axis the line draws. */
const stops = $derived(
	focus.kind === "setup"
		? []
		: markerStops(range, (m) => markerDate(m, range, rows), rows, endDate, plot),
)
</script>

<ViewingMarker
	{month}
	{range}
	{draft}
	{at}
	{rows}
	{stops}
	{plot}
	{width}
	{currency}
	{hidden}
/>
