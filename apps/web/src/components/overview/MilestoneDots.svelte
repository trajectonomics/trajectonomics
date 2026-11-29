<script lang="ts">
import type { ChartRow, PlotBox } from "../../lib/view/overview/focus-chart-axis"
import { lineYAt, type MarkerStop } from "../../lib/view/overview/viewing-marker"

interface Props {
	milestoneStops: readonly MarkerStop[]
	rows: readonly ChartRow[]
	plot: PlotBox
	width: number
	height: number
}

let { milestoneStops, rows, plot, width, height }: Props = $props()
</script>

<!-- The reached Milestones as dots on the line, in the chart's own pixels; hidden from the accessibility tree. -->
<svg
	aria-hidden="true"
	class="pointer-events-none absolute inset-x-0 top-0"
	{width}
	{height}
	viewBox="0 0 {width} {height}"
	preserveAspectRatio="none"
>
	{#each milestoneStops as stop (stop.month)}
		{@const y = lineYAt(stop.month, rows, plot)}
		{#if y === null}
			<line
				data-milestone-dot={stop.month}
				x1={stop.x}
				x2={stop.x}
				y1={plot.bottom - 6}
				y2={plot.bottom}
				stroke-width="2"
				class="stroke-primary print:stroke-foreground"
			/>
		{:else}
			<circle
				data-milestone-dot={stop.month}
				cx={stop.x}
				cy={y}
				r="4"
				stroke-width="2"
				class="fill-card stroke-primary print:stroke-foreground"
			/>
		{/if}
	{/each}
</svg>
