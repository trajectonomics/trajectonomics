<script lang="ts">
import { screen } from "../../client/media.svelte.js"
import { preferences } from "../../client/preferences.svelte.js"
import { formatMonth, yearOf } from "../../lib/format"
import { axisAge } from "../../lib/view/household/model"
import type { LabelBox } from "../../lib/view/overview/focus-label-layout"
import { chartLine, focusLayout, viewingLabelAt } from "../../lib/view/overview/focus-layout"
import { stopWordsFor } from "../../lib/view/overview/focus-stop-words"
import { shortfallLabel } from "../../lib/view/overview/focus-words"
import { viewingAreasFor } from "../../lib/view/overview/viewing-area"
import { viewingFaces, viewingFigureWords } from "../../lib/view/overview/viewing-label"
import { viewingPoint } from "../../lib/view/overview/viewing-point"
import { annualRowsOf } from "../../lib/view/projection/annual"
import FocusChartOverlay from "./FocusChartOverlay.svelte"
import FocusChartSvg from "./FocusChartSvg.svelte"
import FocusLabel from "./FocusLabel.svelte"
import type { FocusChartProps } from "./focus-chart-props"

/** The focus point's chart: the closing net worth, the stop flag and the big label on the viewing dot. */
let { focus, line, run, people, marker = null }: FocusChartProps = $props()
let clientWidth = $state(0)
const width = $derived(clientWidth > 0 ? Math.floor(clientWidth) : 640)
const height = $derived(screen.medium ? 300 : 230)
const endDate = $derived(run?.horizon ?? null)
const currency = $derived(run?.currency ?? "")
const annual = $derived(focus.kind === "setup" || run === null ? [] : annualRowsOf(run))
const start = $derived(
	focus.kind === "setup" ? null : (line.past[0]?.to ?? line.future[0]?.to ?? null),
)
const firstAge = $derived(start === null ? "" : yearOf(start))
const lastRow = $derived(annual.at(-1))
const lastAge = $derived(
	lastRow === undefined ? "" : (axisAge(lastRow.ages, people) ?? yearOf(lastRow.to)),
)
const fallback = $derived<LabelBox>({ width: 220, height: screen.medium ? 48 : 72 })
let measured = $state<LabelBox>({ width: 0, height: 0 })
const box = $derived(measured.width > 0 && measured.height > 0 ? measured : fallback)
const drawn = $derived(chartLine(focus, line))
// The plot's band is sized from a fixed box once a plan answers, so a drag that changes the label never moves the plot.
const layoutBox = $derived(focus.kind === "setup" ? box : fallback)
const layout = $derived(
	focusLayout(drawn, focus.stopDate, endDate, width, height, layoutBox, focus.kind === "reachable"),
)
const point = $derived(viewingPoint(drawn, marker, endDate, layout.chart.plot, currency))
const placement = $derived(
	focus.kind === "setup"
		? layout.label
		: viewingLabelAt(layout.chart, point.x, point.y ?? layout.chart.plot.top, box),
)
const month = $derived(focus.kind === "setup" ? focus.answer : formatMonth(point.month))
const detail = $derived(
	marker === null
		? ""
		: viewingFigureWords(marker.at, marker.month, marker.range, currency, preferences.hidden),
)
const faces = $derived(
	focus.kind === "setup" ? [] : viewingFaces(focus.faces, annual, point.month, people),
)
const areas = $derived(viewingAreasFor(layout.chart, marker === null ? null : point.x))
const stopWords = $derived(stopWordsFor(focus, layout.chart, width, marker?.month ?? null))
const unmet = $derived(focus.unmet === null ? "" : shortfallLabel(focus.unmet, preferences.hidden))

function measuredBy(next: LabelBox): void {
	measured = next
}
</script>

<div bind:clientWidth data-focus-visual class="relative w-full">
	<FocusChartSvg
		{focus}
		chart={layout.chart}
		{width}
		height={layout.height}
		flagBox={layout.flag}
		{unmet}
		{firstAge}
		{lastAge}
		{areas}
		{stopWords}
	/>
	{#if marker !== null && focus.kind !== "setup"}
		<FocusChartOverlay
			{marker}
			{point}
			plot={layout.chart.plot}
			{width}
			height={layout.height}
			{currency}
			hidden={preferences.hidden}
		/>
	{/if}
	<FocusLabel
		{focus}
		{month}
		{detail}
		{faces}
		x={placement.x}
		y={placement.y}
		onmeasure={measuredBy}
	/>
</div>
