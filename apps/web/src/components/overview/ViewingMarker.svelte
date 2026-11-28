<script lang="ts">
import type { ViewingDraft } from "../../client/viewing-date.svelte.js"
import { type ChartRow, type PlotBox } from "../../lib/view/overview/focus-chart-axis"
import {
	type MarkerStop,
	markerKey,
	markerWords,
	markerY,
	nearestMonth,
} from "../../lib/view/overview/viewing-marker"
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
	plot: PlotBox
	width: number
	currency: string
	hidden: boolean
}

let { month, range, draft, at, rows, stops, plot, width, currency, hidden }: Props = $props()
const words = $derived(markerWords(at, month, range, currency, hidden))
const x = $derived(stops.find((stop) => stop.month === month)?.x ?? plot.left)
const dotY = $derived(markerY(month, rows, plot))
let dragging = false

/** A key drafts a month and waits; a drag holds it until release, which writes once. */
function moveTo(next: string | null, pointer = false): void {
	if (next === null || next === draft.month) return
	if (pointer) draft.month = next
	else {
		draft.show(next)
		draft.commitSoon(range)
	}
}

function onKey(event: KeyboardEvent): void {
	const next = markerKey(event.key, month, range)
	if (next === null) return
	event.preventDefault()
	moveTo(next)
}

/** Turns a pointer's x into the nearest month on the chart's date axis. */
function monthAtX(clientX: number, target: HTMLElement): string | null {
	const box = target.getBoundingClientRect()
	const chartX = plot.left + ((clientX - box.left) / box.width) * (plot.right - plot.left)
	return nearestMonth(chartX, stops)
}

function onDown(event: PointerEvent): void {
	const target = event.currentTarget as HTMLElement
	target.setPointerCapture(event.pointerId)
	dragging = true
	moveTo(monthAtX(event.clientX, target), true)
}

function onMove(event: PointerEvent): void {
	if (dragging) moveTo(monthAtX(event.clientX, event.currentTarget as HTMLElement), true)
}

function onUp(): void {
	if (!dragging) return
	dragging = false
	void draft.commitNow(range)
}
</script>

<ViewingRule label={words.label} {x} {width} {plot} {dotY} />
<div
	role="slider"
	tabindex="0"
	data-viewing-marker
	aria-label="Viewing date"
	aria-orientation="horizontal"
	aria-valuemin="0"
	aria-valuemax={monthCount(range) - 1}
	aria-valuenow={monthIndex(month, range)}
	aria-valuetext={words.valueText}
	title={words.valueText}
	class="absolute z-20 cursor-ew-resize rounded-sm print:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
	style:left={`${(plot.left / width) * 100}%`}
	style:width={`${((plot.right - plot.left) / width) * 100}%`}
	style:top={`${plot.top}px`}
	style:height={`${plot.bottom - plot.top}px`}
	style:touch-action="pan-y"
	onkeydown={onKey}
	onpointerdown={onDown}
	onpointermove={onMove}
	onpointerup={onUp}
	onpointercancel={onUp}
></div>
