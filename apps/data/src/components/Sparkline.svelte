<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { sparklinePoints } from "../lib/product"

let {
	values,
	label,
}: {
	values: { day: string; value: number }[]
	label: string
} = $props()

const points = $derived(sparklinePoints(values))
</script>

{#if points !== null}
	<svg
		class="sparkline"
		viewBox="0 0 100 28"
		role="img"
		aria-label={label}
		preserveAspectRatio="none"
	>
		<polyline points={points}></polyline>
	</svg>
{/if}
