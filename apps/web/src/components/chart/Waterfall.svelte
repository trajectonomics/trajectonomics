<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import { waterfallLayout } from "../../lib/chart/waterfall"
import type { WaterfallColumn, WaterfallEntry } from "../../lib/chart/waterfall-types"
import WaterfallColumnView from "./WaterfallColumn.svelte"

interface Props {
	entries: readonly WaterfallEntry[]
	currency: string
	colourOf: (column: WaterfallColumn) => string
	short?: boolean
	emptyLabel?: string | null
	height?: number
}

let {
	entries,
	currency,
	colourOf,
	short = false,
	emptyLabel = null,
	height = 200,
}: Props = $props()
let width = $state(0)
const chartWidth = $derived(width > 0 ? Math.floor(width) : 360)
const layout = $derived(waterfallLayout(entries, chartWidth, height, { short }))
const hidden = $derived(preferences.hidden)
</script>

<div bind:clientWidth={width} class="relative w-full" style:height="{height}px">
	<svg
		data-waterfall
		aria-hidden="true"
		width={chartWidth}
		height={height}
		viewBox="0 0 {chartWidth} {height}"
		preserveAspectRatio="none"
		class="block h-full w-full text-xs"
	>
		<line
			x1="0"
			y1={layout.zeroY}
			x2={chartWidth}
			y2={layout.zeroY}
			class="stroke-border print:stroke-foreground"
		/>
		{#each layout.connectors as connector, index (index)}
			<line
				x1={connector.x1}
				y1={connector.y1}
				x2={connector.x2}
				y2={connector.y2}
				stroke-dasharray="3 3"
				class="stroke-muted-foreground print:stroke-foreground"
			/>
		{/each}
		{#each layout.columns as column (column.key)}
			<WaterfallColumnView {column} {currency} {hidden} {height} colour={colourOf(column)} />
		{/each}
		{#if emptyLabel !== null}
			<text
				aria-hidden="true"
				data-waterfall-label
				x={chartWidth / 2}
				y={height / 2}
				text-anchor="middle"
				class="fill-muted-foreground text-xs">{emptyLabel}</text
			>
		{/if}
	</svg>
</div>
