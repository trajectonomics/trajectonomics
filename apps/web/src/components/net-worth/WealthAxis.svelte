<script lang="ts">
import { WEALTH_MARGIN, type WealthLayout } from "../../lib/view/net-worth/wealth-chart"

interface Props {
	layout: WealthLayout
	width: number
	height: number
	/** The words beside the viewing rule, naming the month or the plan year it stands at. */
	markerLabel: string
}

let { layout, width, height, markerLabel }: Props = $props()

const edge = $derived(width - WEALTH_MARGIN.right)
const atJoin = $derived(
	layout.joinX !== null && layout.markerX !== null && Math.abs(layout.joinX - layout.markerX) < 0.5,
)

function anchorAt(x: number): "start" | "middle" | "end" {
	if (x + 40 > width) return "end"
	return x - 40 < 0 ? "start" : "middle"
}
</script>

<!-- The month labels, the zero rule, the dashed join at the As-of and the viewing rule. -->
<g data-wealth-axis>
	{#each layout.ticks as tick (tick.label)}
		<text
			x={tick.x}
			y={height - 8}
			text-anchor={anchorAt(tick.x)}
			class="fill-muted-foreground text-xs">{tick.label}</text
		>
	{/each}
	<line
		data-wealth-zero
		x1={WEALTH_MARGIN.left}
		x2={edge}
		y1={layout.zeroY}
		y2={layout.zeroY}
		class="stroke-border"
	/>
	{#if layout.joinX !== null}
		<line
			data-wealth-join
			data-wealth-marker={atJoin ? "" : undefined}
			x1={layout.joinX}
			x2={layout.joinX}
			y1={WEALTH_MARGIN.top}
			y2={height - WEALTH_MARGIN.bottom}
			stroke-dasharray="4 3"
			class="stroke-muted-foreground"
		/>
		<text
			x={layout.joinX}
			y={WEALTH_MARGIN.top - 10}
			text-anchor={anchorAt(layout.joinX)}
			class="fill-muted-foreground text-xs">Today</text
		>
	{/if}
	{#if layout.markerX !== null && !atJoin}
		<line
			data-wealth-marker
			x1={layout.markerX}
			x2={layout.markerX}
			y1={WEALTH_MARGIN.top}
			y2={height - WEALTH_MARGIN.bottom}
			stroke-dasharray="2 3"
			class="stroke-foreground"
		/>
		<text
			x={layout.markerX}
			y={WEALTH_MARGIN.top + 12}
			text-anchor={anchorAt(layout.markerX)}
			class="fill-foreground text-xs">{markerLabel}</text
		>
	{/if}
</g>
