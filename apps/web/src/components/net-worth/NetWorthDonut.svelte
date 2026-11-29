<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import { formatCompact, maskMoney } from "../../lib/format"
import type { CompositionAt, DonutPart } from "../../lib/view/net-worth/composition-at"
import { donutLayout } from "../../lib/view/net-worth/donut-geometry"

interface Props {
	composition: CompositionAt
	/** The SVG's own size; CSS draws it at 184px on a phone and 220px from `sm` up. */
	size: number
}

let { composition, size = 220 }: Props = $props()
const middle = $derived(size / 2)
const layout = $derived(donutLayout(composition, size))
const hole = $derived(
	composition.total === null
		? ""
		: preferences.hidden
			? maskMoney(formatCompact(composition.total))
			: formatCompact(composition.total),
)

const FILL: Record<DonutPart["tone"] | "net" | "track", string | undefined> = {
	one: "fill-chart-1",
	two: "fill-chart-2",
	three: "fill-chart-3",
	other: "fill-muted-foreground/40",
	debt: undefined,
	net: "fill-foreground",
	track: "fill-muted/25",
}
</script>

<!-- One picture at the viewing month: assets outside, debts hatched inside, net worth in the hole. -->
<svg
	data-net-worth-donut
	aria-hidden="true"
	width={size}
	height={size}
	viewBox="0 0 {size} {size}"
	class="block h-[184px] w-[184px] shrink-0 sm:h-[220px] sm:w-[220px]"
>
	<defs>
		<pattern
			id="net-worth-debt-hatch"
			width="6"
			height="6"
			patternUnits="userSpaceOnUse"
			patternTransform="rotate(45)"
		>
			<rect width="6" height="6" class="fill-chart-4" fill-opacity="0.2" />
			<line x1="0" y1="0" x2="0" y2="6" class="stroke-chart-4" stroke-width="2" />
		</pattern>
	</defs>
	{#each layout.outer as arc (arc.key)}
		<path
			d={arc.d}
			class={FILL[arc.tone]}
			fill={arc.tone === "debt" ? "url(#net-worth-debt-hatch)" : undefined}
		/>
	{/each}
	{#each layout.inner as arc (arc.key)}
		<path
			d={arc.d}
			class={FILL[arc.tone]}
			fill={arc.tone === "debt" ? "url(#net-worth-debt-hatch)" : undefined}
		/>
	{/each}
	<text
		x={middle}
		y={middle}
		text-anchor="middle"
		dominant-baseline="central"
		class="fill-foreground font-bold tracking-tight text-[clamp(1.875rem,4vw,2.75rem)]">{hole}</text
	>
</svg>
