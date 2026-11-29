<script lang="ts">
import type { PlotBox } from "../../lib/view/overview/focus-chart-axis"

interface Props {
	x: number
	width: number
	plot: PlotBox
	dotY: number | null
}

/** The dashed viewing rule and its accent dot; the big label beside them carries the words and the title. */
let { x, width, plot, dotY }: Props = $props()
const height = $derived(plot.bottom - plot.top)
</script>

<!-- The rule and the dot print; the hit area they sit beside does not. -->
<div
	data-viewing-rule
	class="pointer-events-none absolute z-10 w-px"
	style:left={`${(x / width) * 100}%`}
	style:top={`${plot.top}px`}
>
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
			<circle
				cx="0"
				cy={dotY - plot.top}
				r="5"
				stroke-width="2"
				class="fill-accent stroke-background print:fill-foreground"
			/>
		{/if}
	</svg>
</div>
