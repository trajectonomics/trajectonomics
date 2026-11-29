<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import { useFill } from "../../lib/view/cashflow/flow-colour"
import type { CashflowFocus } from "../../lib/view/cashflow/focus"
import {
	type WaterfallColumn,
	waterfallColumns,
	waterfallConnectors,
} from "../../lib/view/cashflow/waterfall"
import WaterfallColumnView from "./WaterfallColumn.svelte"

interface Props {
	focus: CashflowFocus
}

let { focus }: Props = $props()
const HEIGHT = 200
let width = $state(0)
const chartWidth = $derived(width > 0 ? Math.floor(width) : 360)
const columns = $derived(waterfallColumns(focus, chartWidth, HEIGHT))
const connectors = $derived(waterfallConnectors(columns))
const hidden = $derived(preferences.hidden)
const zeroY = $derived(
	focus.short ? (columns[1]?.y ?? 0) : (columns[0]?.y ?? 0) + (columns[0]?.h ?? 0),
)

function colourOf(column: WaterfallColumn): string {
	if (column.kind === "unmet") return "fill-destructive print:fill-foreground/30"
	if (column.kind === "total") return "fill-success/70 print:fill-foreground/30"
	if (column.kind === "left") return `${useFill("left-over")} print:fill-foreground/30`
	const kind = column.key === "tax" ? "tax" : column.key === "saving" ? "saving" : "spending"
	return `${useFill(kind)} print:fill-foreground/15`
}
</script>

<div bind:clientWidth={width} class="relative w-full" style:height="{HEIGHT}px">
	<svg
		data-waterfall
		aria-hidden="true"
		width={chartWidth}
		height={HEIGHT}
		viewBox="0 0 {chartWidth} {HEIGHT}"
		preserveAspectRatio="none"
		class="block h-full w-full text-xs"
	>
		<line
			x1="0"
			y1={zeroY}
			x2={chartWidth}
			y2={zeroY}
			class="stroke-border print:stroke-foreground"
		/>
		{#each connectors as connector, index (index)}
			<line
				x1={connector.x1}
				y1={connector.y1}
				x2={connector.x2}
				y2={connector.y2}
				stroke-dasharray="3 3"
				class="stroke-muted-foreground print:stroke-foreground"
			/>
		{/each}
		{#each columns as column (column.key)}
			<WaterfallColumnView
				{column}
				currency={focus.currency}
				{hidden}
				colour={colourOf(column)}
			/>
		{/each}
		{#if focus.emptyBar}
			<text
				aria-hidden="true"
				data-waterfall-label
				x={chartWidth / 2}
				y="100"
				text-anchor="middle"
				class="fill-muted-foreground text-xs">nothing in or out</text
			>
		{/if}
	</svg>
</div>
