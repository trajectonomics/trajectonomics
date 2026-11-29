<script lang="ts">
import type { Snippet } from "svelte"
import { formatDate } from "../../lib/format"
import { type WealthLayout, wealthLayout } from "../../lib/view/net-worth/wealth-chart"
import type { WealthView } from "../../lib/view/net-worth/wealth-view"
import WealthAxis from "./WealthAxis.svelte"
import WealthBands from "./WealthBands.svelte"
import WealthLegend from "./WealthLegend.svelte"

interface Props {
	wealth: WealthView
	height: number
	/** The big answer figure, placed where the eye already is, above the chart. */
	answer: Snippet
}

let { wealth, height, answer }: Props = $props()

const HALO =
	"[text-shadow:0_0_3px_var(--ds-color-background),0_0_6px_var(--ds-color-background),0_0_2px_var(--ds-color-background)]"
let width = $state(0)
const chartWidth = $derived(width > 0 ? Math.floor(width) : 640)
const layout = $derived<WealthLayout>(
	wealthLayout(wealth.columns, wealth.groups, chartWidth, height, wealth.marked),
)
const markerLabel = $derived(
	wealth.marked === null
		? ""
		: wealth.kind === "future"
			? `Plan year ending ${formatDate(wealth.marked)}`
			: wealth.kind === "past"
				? `Month ending ${formatDate(wealth.marked)}`
				: "Today",
)
</script>

<!-- One chart for every viewing month: assets above zero, debts below, the net line over both. -->
<div class="space-y-2" data-wealth-chart>
	<div bind:clientWidth={width} class="relative w-full" style:height="{height}px">
		<svg
			aria-hidden="true"
			width={chartWidth}
			{height}
			viewBox="0 0 {chartWidth} {height}"
			preserveAspectRatio="none"
			class="block h-full w-full"
		>
			<WealthBands {layout} />
			<WealthAxis {layout} width={chartWidth} {height} {markerLabel} />
		</svg>
		<span class="absolute inset-x-0 top-0 flex justify-end px-2 text-right {HALO}">
			{@render answer()}
		</span>
	</div>
	<p data-wealth-caption class="text-xs text-muted-foreground">{wealth.caption}</p>
	<WealthLegend groups={wealth.groups} />
</div>
