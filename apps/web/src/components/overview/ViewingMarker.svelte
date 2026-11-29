<script lang="ts">
import type { ViewingDraft } from "../../client/viewing-date.svelte.js"
import { ViewingMarkerInput } from "../../client/viewing-marker.svelte.js"
import type { ChartRow, PlotBox } from "../../lib/view/overview/focus-chart-axis"
import { markerWords } from "../../lib/view/overview/marker-words"
import { markerY } from "../../lib/view/overview/marker-y"
import type { MarkerStop } from "../../lib/view/overview/viewing-marker"
import { monthCount, monthIndex, type ViewingRange } from "../../lib/view/viewing-date/range"
import type { NetWorthAt } from "../../lib/view/viewing-date/rows"
import ViewingRule from "./ViewingRule.svelte"

interface Props {
	month: string
	range: ViewingRange
	draft: ViewingDraft
	at: NetWorthAt
	rows: readonly ChartRow[]
	stops: readonly MarkerStop[]
	milestones: readonly MarkerStop[]
	/** The reached Milestones on screen, named in the slider's spoken value and the rule's hover title. */
	milestone: string | null
	plot: PlotBox
	width: number
	currency: string
	hidden: boolean
}

let {
	month,
	range,
	draft,
	at,
	rows,
	stops,
	milestones,
	milestone,
	plot,
	width,
	currency,
	hidden,
}: Props = $props()
const words = $derived(markerWords(at, month, range, currency, hidden))
// The visible rule keeps the month's own label: a long Milestone name would scroll a phone sideways. The chips
// name every Milestone, and the spoken value and hover title carry the name for anyone who cannot see them.
const valueText = $derived(
	milestone === null ? words.valueText : `${words.valueText}, ${milestone}`,
)
const x = $derived(stops.find((stop) => stop.month === month)?.x ?? plot.left)
const dotY = $derived(markerY(month, rows, plot, at, currency))
const input = new ViewingMarkerInput()

// The draft belongs to this marker: leaving the page, or hiding it under a lens, drops an unwritten month.
$effect(() => () => draft.cancel())
</script>

<ViewingRule label={words.label} title={valueText} {x} {width} {plot} {dotY} />
<div
	role="slider"
	tabindex="0"
	data-viewing-marker
	aria-label="Viewing date"
	aria-orientation="horizontal"
	aria-valuemin="0"
	aria-valuemax={monthCount(range) - 1}
	aria-valuenow={monthIndex(month, range)}
	aria-valuetext={valueText}
	class="absolute z-0 cursor-ew-resize rounded-sm print:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
	style:left={`${(plot.left / width) * 100}%`}
	style:width={`${((plot.right - plot.left) / width) * 100}%`}
	style:top={`${plot.top}px`}
	style:height={`${plot.bottom - plot.top}px`}
	style:touch-action="pan-y"
	onkeydown={(event) => input.key(event, month, range, draft)}
	onpointerdown={(event) => input.down(event, draft, stops, milestones, plot)}
	onpointermove={(event) => input.move(event, draft, stops, milestones, plot)}
	onpointerup={(event) => input.up(event, range, draft, stops, milestones, plot)}
	onpointercancel={(event) => input.cancel(draft, event.pointerId)}
	onlostpointercapture={(event) => input.cancel(draft, event.pointerId)}
></div>
