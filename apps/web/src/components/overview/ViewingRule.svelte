<script lang="ts">
import type { PlotBox } from "../../lib/view/overview/focus-chart-axis"

interface Props {
	label: string
	x: number
	width: number
	plot: PlotBox
	dotY: number | null
}

let { label, x, width, plot, dotY }: Props = $props()
const height = $derived(plot.bottom - plot.top)
</script>

<!-- The rule, dot and label print; the hit area they sit beside does not. -->
<div
	class="pointer-events-none absolute z-10 w-px"
	style:left={`${(x / width) * 100}%`}
	style:top={`${plot.top}px`}
>
	<span
		data-viewing-marker-label
		class="absolute bottom-full left-0 mb-2 -translate-x-1/2 whitespace-nowrap rounded bg-background px-1.5 py-0.5 text-xs font-medium text-foreground shadow-sm print:shadow-none"
	>
		{label}
	</span>
	<svg aria-hidden="true" width="1" height={height} class="absolute left-0 top-0 overflow-visible">
		<line
			x1="0"
			y1="0"
			x2="0"
			y2={height}
			stroke-width="1"
			stroke-dasharray="3 3"
			class="stroke-foreground/60 print:stroke-foreground"
		/>
		{#if dotY !== null}
			<circle cx="0" cy={dotY - plot.top} r="4" class="fill-foreground" />
		{/if}
	</svg>
</div>
