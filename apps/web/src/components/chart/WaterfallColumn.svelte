<script lang="ts">
import type { WaterfallColumn } from "../../lib/chart/waterfall-types"
import { formatCompact, isAboveZero, MINUS, maskMoney } from "../../lib/format"

interface Props {
	column: WaterfallColumn
	currency: string
	hidden: boolean
	colour: string
	/** The chart's height: the names sit along its bottom edge. */
	height: number
}

let { column, currency, hidden, colour, height }: Props = $props()
const centre = $derived(column.x + column.w / 2)
const shown = $derived(
	hidden
		? maskMoney(column.amount)
		: (column.kind === "step" || column.kind === "unmet") && isAboveZero(column.amount)
			? `${MINUS}${formatCompact(column.amount)}`
			: formatCompact(column.amount),
)
const lines = $derived(column.name.split(" "))
</script>

<rect
	data-waterfall-column={column.kind}
	x={column.x}
	y={column.y}
	width={column.w}
	height={column.h}
	class={colour}
>
	{#if hidden}
		<title>{column.name}: amount hidden</title>
	{:else}
		<title>{`${column.name}: ${column.amount} ${currency}`}</title>
	{/if}
</rect>
<text
	aria-hidden="true"
	data-waterfall-label
	x={centre}
	y="12"
	text-anchor="middle"
	class="fill-foreground tabular-nums text-[10px]">{shown}</text
>
<text
	aria-hidden="true"
	data-waterfall-label
	x={centre}
	y={height - 16}
	text-anchor="middle"
	class="fill-muted-foreground text-[10px]">
	{#each lines as line, index}
		<tspan x={centre} dy={index === 0 ? 0 : 11}>{line}</tspan>
	{/each}
</text>
