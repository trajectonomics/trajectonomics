<script lang="ts">
import type { PlotBox } from "../../lib/view/overview/focus-chart-axis"

interface Props {
	label: string
	title: string
	x: number
	width: number
	plot: PlotBox
	dotY: number | null
}

let { label, title, x, width, plot, dotY }: Props = $props()
const height = $derived(plot.bottom - plot.top)
let labelWidth = $state(0)
// The rule and the dot stay at the true x. Only the label shifts: centre it when it fits, anchor it at
// whichever edge it would otherwise cross. It keeps its centred look until the browser has measured it.
const left = $derived(
	labelWidth > 0
		? Math.max(0, Math.min(Math.max(0, width - labelWidth), x - labelWidth / 2)) - x
		: null,
)
</script>

<!-- The rule, dot and label print; the hit area they sit beside does not. -->
<div
	class="pointer-events-none absolute z-10 w-px"
	style:left={`${(x / width) * 100}%`}
	style:top={`${plot.top}px`}
>
	<span
		data-viewing-marker-label
		{title}
		bind:clientWidth={labelWidth}
		class="pointer-events-auto absolute bottom-full left-0 mb-2 whitespace-nowrap rounded bg-background px-1.5 py-0.5 text-xs font-medium text-foreground shadow-sm print:shadow-none {left === null
			? '-translate-x-1/2'
			: ''}"
		style:left={left === null ? undefined : `${left}px`}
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
