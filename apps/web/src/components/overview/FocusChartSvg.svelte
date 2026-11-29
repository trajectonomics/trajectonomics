<script lang="ts">
import type { FocusView } from "../../lib/view/overview/focus"
import { type FocusChartGeometry, placeholderPath } from "../../lib/view/overview/focus-chart"
import type { StopWords } from "../../lib/view/overview/focus-stop-words"
import type { ViewingAreas } from "../../lib/view/overview/viewing-area"
import FocusAxisAge from "./FocusAxisAge.svelte"
import FocusBar from "./FocusBar.svelte"
import FocusFlag from "./FocusFlag.svelte"
import FocusJoinMark from "./FocusJoinMark.svelte"
import FocusPastLine from "./FocusPastLine.svelte"
import FocusStopFlag from "./FocusStopFlag.svelte"

interface Props {
	focus: FocusView
	chart: FocusChartGeometry
	width: number
	height: number
	flagBox: { readonly x: number; readonly y: number } | null
	unmet: string
	firstAge: string
	lastAge: string
	areas: ViewingAreas | null
	stopWords: StopWords | null
}

/** The focus point's SVG: the line and its fills, the stop pennant, the flag or the bar, and both ages. */
let { focus, chart, width, height, flagBox, unmet, firstAge, lastAge, areas, stopWords }: Props =
	$props()
</script>

<svg
	data-focus-chart
	aria-hidden="true"
	{width}
	{height}
	viewBox="0 0 {width} {height}"
	preserveAspectRatio="none"
	class="block w-full"
>
	{#if focus.kind === "setup"}
		<path
			d={placeholderPath(chart.plot)}
			fill="none"
			stroke-width="2"
			stroke-dasharray="6 4"
			class="stroke-muted-foreground print:stroke-foreground"
		/>
	{:else}
		{#if chart.pastLine !== ""}
			<FocusPastLine d={chart.pastLine} />
		{/if}
		{#if chart.accent}
			<path
				d={areas ? areas.after : chart.accent.area}
				data-focus-after-area={areas !== null ? true : undefined}
				fill-opacity={focus.kind === "runsOut" ? 0.08 : 0.16}
				class="fill-accent print:fill-foreground print:[fill-opacity:0.2]"
			/>
			<path
				d={chart.accent.line}
				data-focus-line
				fill="none"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				class="stroke-accent print:stroke-foreground"
			/>
		{/if}
		<path
			d={areas ? areas.before : chart.foreground.area}
			fill-opacity="0.06"
			class="fill-foreground"
		/>
		<path
			d={chart.foreground.line}
			data-focus-line
			fill="none"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			class="stroke-foreground"
		/>
		{#if chart.join}
			<FocusJoinMark x={chart.join.x} y={chart.join.y} />
		{/if}
	{/if}
	{#if chart.stop && stopWords}
		<FocusStopFlag stop={chart.stop} words={stopWords} reachable={focus.kind === "reachable"} />
	{/if}
	{#if focus.kind === "reachable" && chart.flag && flagBox}
		<FocusFlag x={chart.flag.x} y={chart.flag.y} year={focus.horizonYear ?? ""} box={flagBox} />
	{/if}
	{#if focus.kind === "runsOut" && chart.bar}
		<FocusBar bar={chart.bar} {unmet} />
	{/if}
	<FocusAxisAge plot={chart.plot} {height} first={firstAge} last={lastAge} />
</svg>
