<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { sparkline } from "../lib/product"

let {
	values,
	label,
}: {
	values: { day: string; value: number }[]
	label: string
} = $props()

const geometry = $derived(sparkline(values))
</script>

{#if geometry !== null}
	<svg
		class="sparkline"
		viewBox="0 0 100 28"
		role="img"
		aria-label={label}
		preserveAspectRatio="none"
	>
		<path class="sparkline-area" d={geometry.area}></path>
		<polyline class="sparkline-line" points={geometry.line}></polyline>
		<!-- A zero-length round-capped stroke keeps the last point a dot although the viewBox stretches. -->
		<line
			class="sparkline-dot"
			x1={geometry.lastX}
			y1={geometry.lastY}
			x2={geometry.lastX}
			y2={geometry.lastY}
		></line>
	</svg>
{/if}
