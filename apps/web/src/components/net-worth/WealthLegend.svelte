<script lang="ts">
import type { WealthBand, WealthTone } from "../../lib/view/net-worth/wealth-groups"

interface Props {
	groups: readonly WealthBand[]
}

let { groups }: Props = $props()

/** Brand colours by band: the top three assets, the rest, then the hatched debts. */
const COLOUR: Record<WealthTone, string> = {
	one: "var(--color-chart-1)",
	two: "var(--color-chart-2)",
	three: "var(--color-chart-3)",
	other: "var(--color-muted-foreground)",
	debt: "var(--color-chart-4)",
}
</script>

<!-- A small legend, only where a band's name cannot sit on the band itself. -->
{#if groups.length > 0}
	<ul data-wealth-legend class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
		{#each groups as band (band.key)}
			<li class="flex items-center gap-1.5">
				<span
					aria-hidden="true"
					class="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
					style:background-color={COLOUR[band.tone]}
					style:opacity={band.tone === "other" ? 0.4 : 1}
					style:background-image={band.tone === "debt"
						? "repeating-linear-gradient(45deg, transparent 0 2px, var(--color-background) 2px 4px)"
						: undefined}
				></span>
				<span>{band.label}</span>
			</li>
		{/each}
	</ul>
{/if}
