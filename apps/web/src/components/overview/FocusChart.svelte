<script lang="ts">
import { screen } from "../../client/media.svelte.js"
import { preferences } from "../../client/preferences.svelte.js"
import type { ViewingDraft } from "../../client/viewing-date.svelte.js"
import type { ProjectionRun } from "../../lib/contract"
import { yearOf } from "../../lib/format"
import { axisAge } from "../../lib/view/household/model"
import type { PersonNames } from "../../lib/view/item-names"
import type { FocusView } from "../../lib/view/overview/focus"
import type { FocusLine } from "../../lib/view/overview/focus-chart-axis"
import type { LabelBox } from "../../lib/view/overview/focus-label-layout"
import { chartLine, focusLayout } from "../../lib/view/overview/focus-layout"
import { shortfallLabel } from "../../lib/view/overview/focus-words"
import { annualRowsOf } from "../../lib/view/projection/annual"
import type { ViewingRange } from "../../lib/view/viewing-date/range"
import type { NetWorthAt } from "../../lib/view/viewing-date/rows"
import FocusChartMarker from "./FocusChartMarker.svelte"
import FocusChartSvg from "./FocusChartSvg.svelte"
import FocusLabel from "./FocusLabel.svelte"

interface Marker {
	month: string
	range: ViewingRange
	draft: ViewingDraft
	at: NetWorthAt
}

interface Props {
	focus: FocusView
	/** The line the chart draws: the history and the As-of, then the plan. */
	line: FocusLine
	/** The plan's projection, for its horizon and the ages its annual rows state. */
	run: ProjectionRun | null
	people: PersonNames
	/** Absent while a What-if lens owns the line. */
	marker?: Marker | null | undefined
}

/** The focus point's one chart: the closing net worth over time, the stop point and the answer written on it. */
let { focus, line, run, people, marker = null }: Props = $props()
let clientWidth = $state(0)
const width = $derived(clientWidth > 0 ? Math.floor(clientWidth) : 640)
const height = $derived(screen.medium ? 300 : 230)
const annual = $derived(focus.kind === "setup" || run === null ? [] : annualRowsOf(run))
/** The chart's first date: the first history month-end, else the As-of. */
const start = $derived(
	focus.kind === "setup" ? null : (line.past[0]?.to ?? line.future[0]?.to ?? null),
)
/** A history month-end has no annual row of its own, so the axis starts with that year. */
const firstAge = $derived(start === null ? "" : yearOf(start))
const lastRow = $derived(annual.at(-1))
const lastAge = $derived(
	lastRow === undefined ? "" : (axisAge(lastRow.ages, people) ?? yearOf(lastRow.to)),
)
/** The box the label draws before its own text is measured; a phone stacks the faces under the answer. */
const fallback = $derived<LabelBox>({ width: 220, height: screen.medium ? 48 : 72 })
let measured = $state<LabelBox>({ width: 0, height: 0 })
const box = $derived(measured.width > 0 && measured.height > 0 ? measured : fallback)
const drawn = $derived(chartLine(focus, line))
const layout = $derived(
	focusLayout(
		drawn,
		focus.stopDate,
		run?.horizon ?? null,
		width,
		height,
		box,
		focus.kind === "reachable",
	),
)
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
	/>
	{#if marker !== null && focus.kind !== "setup"}
		<FocusChartMarker
			{focus}
			line={drawn}
			month={marker.month}
			range={marker.range}
			draft={marker.draft}
			at={marker.at}
			plot={layout.chart.plot}
			{width}
			endDate={run?.horizon ?? null}
			currency={run?.currency ?? ""}
			hidden={preferences.hidden}
		/>
	{/if}
	<FocusLabel {focus} x={layout.label.x} y={layout.label.y} onmeasure={measuredBy} />
</div>
