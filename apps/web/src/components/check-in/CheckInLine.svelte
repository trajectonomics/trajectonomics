<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import { formatCompact, formatDate, maskMoney } from "../../lib/format"
import type { CheckInLine as CheckInLineView } from "../../lib/view/check-in/month-line"
import { checkInGeometry } from "../../lib/view/check-in/month-line-geometry"
import { ANSWER_TEXT } from "../ui/focus"

interface Props {
	/** The line to draw: today, the year behind it and the plan ahead. */
	line: CheckInLineView
}

let { line }: Props = $props()
const HEIGHT = 220
let width = $state(0)
const chartWidth = $derived(width > 0 ? Math.floor(width) : 640)
const geometry = $derived(checkInGeometry(line, chartWidth, HEIGHT))
const hidden = $derived(preferences.hidden)
const answer = $derived(hidden ? maskMoney(line.today.amount) : formatCompact(line.today.amount))
const end = $derived(line.plan.at(-1) ?? null)
const endAmount = $derived(
	end === null ? "" : hidden ? maskMoney(end.amount) : formatCompact(end.amount),
)
const labelTop = $derived(
	geometry.planEnd === null ? 0 : Math.max(16, Math.min(HEIGHT - 22, geometry.planEnd.y - 22)),
)
</script>

<!-- One picture: the solid year behind today joins the dashed year the plan projects. -->
<div class="w-full" bind:clientWidth={width} style:height="{HEIGHT}px">
	<svg
		data-check-in-line
		aria-hidden="true"
		width={chartWidth}
		height={HEIGHT}
		viewBox="0 0 {chartWidth} {HEIGHT}"
		class="block h-full w-full"
	>
		{#if geometry.area}
			<path d={geometry.area} class="fill-accent" fill-opacity="0.10" />
		{/if}
		<line x1="0" y1={geometry.zeroY} x2={chartWidth} y2={geometry.zeroY} class="stroke-border" />
		{#if geometry.plan}
			<path
				d={geometry.plan}
				fill="none"
				stroke-width="2"
				stroke-dasharray="6 4"
				stroke-linecap="round"
				class="stroke-muted-foreground"
			/>
		{/if}
		{#if geometry.past}
			<path
				d={geometry.past}
				fill="none"
				stroke-width="2.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				class="stroke-accent"
			/>
		{/if}
		<circle cx={geometry.today.x} cy={geometry.today.y} r="5" class="fill-accent" />
		<text x="8" y="44" data-focus-answer class="fill-foreground {ANSWER_TEXT}"
			>{answer}<tspan class="fill-muted-foreground text-sm"> {line.currency}</tspan></text
		>
		<text x="8" y="60" class="fill-muted-foreground text-xs"
			>As of {formatDate(line.today.date)}</text
		>
		{#if geometry.planEnd !== null && line.planName !== null && end !== null}
			<text x={geometry.planEnd.x} y={labelTop} text-anchor="end" class="fill-muted-foreground text-xs"
				>Plan, {line.planName}</text
			>
			<text
				x={geometry.planEnd.x}
				y={labelTop + 14}
				text-anchor="end"
				class="fill-foreground text-sm tabular-nums">{endAmount} {line.currency}</text
			>
		{/if}
	</svg>
</div>
