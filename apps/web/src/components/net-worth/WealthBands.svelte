<script lang="ts">
import type { WealthBandArea, WealthLayout } from "../../lib/view/net-worth/wealth-chart"
import type { WealthTone } from "../../lib/view/net-worth/wealth-groups"

interface Props {
	layout: WealthLayout
}

let { layout }: Props = $props()

/** The three largest assets, the rest and the debts; debts carry a hatch as well as a colour. */
const FILL: Record<WealthTone, string> = {
	one: "fill-chart-1",
	two: "fill-chart-2",
	three: "fill-chart-3",
	other: "fill-muted-foreground/40",
	debt: "fill-chart-4",
}

function fillOf(band: WealthBandArea): string | undefined {
	return band.tone === "debt" ? "url(#wealth-debt-hatch)" : undefined
}
</script>

<!-- The stacked bands: history at full strength, the plan faded; the net line sits on top of both. -->
<g data-wealth-bands>
	<defs>
		<pattern
			id="wealth-debt-hatch"
			width="6"
			height="6"
			patternUnits="userSpaceOnUse"
			patternTransform="rotate(45)"
		>
			<rect width="6" height="6" class="fill-chart-4" fill-opacity="0.2" />
			<line x1="0" y1="0" x2="0" y2="6" class="stroke-chart-4" stroke-width="2" />
		</pattern>
	</defs>
	{#each layout.bands as band (band.key)}
		{#if band.history}
			<path d={band.history} class={FILL[band.tone]} fill={fillOf(band)} fill-opacity="0.85" />
		{/if}
		{#if band.plan}
			<path d={band.plan} class={FILL[band.tone]} fill={fillOf(band)} fill-opacity="0.32" />
		{/if}
	{/each}
	{#if layout.netPath}
		<path
			d={layout.netPath}
			fill="none"
			stroke-width="2.5"
			stroke-linejoin="round"
			class="stroke-foreground"
		/>
	{/if}
	{#if layout.planNetPath}
		<path
			d={layout.planNetPath}
			fill="none"
			stroke-width="2.5"
			stroke-linejoin="round"
			stroke-dasharray="6 4"
			class="stroke-foreground"
		/>
	{/if}
</g>
