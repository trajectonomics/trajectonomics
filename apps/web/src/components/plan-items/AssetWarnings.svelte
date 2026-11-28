<script lang="ts">
import { formatDate } from "../../lib/format"
import type { AssetCardView } from "../../lib/view/plan-items/asset-card"

interface Props {
	card: AssetCardView
}

/** The asset's notes that need attention now: money the engine could not fund, and a change made outside the form. */
let { card }: Props = $props()
</script>

{#if card.unfunded.length > 0 || card.outside.length > 0}
	<div class="mt-3 space-y-1 text-sm">
		{#each card.unfunded as span (span.from)}
			<p role="note" class="text-xs text-muted-foreground">The engine reports money not funded in {formatDate(span.from)} to {formatDate(span.to)}, when this asset is bought or sold: an obligation paid on a day a Contribution is due leaves it unfunded that month. See Cash flow.</p>
		{/each}
		{#if card.outside.length > 0}
			<p role="note" class="text-xs text-destructive">This asset was changed outside the form: {card.outside.join(", ")} {card.outside.length === 1 ? "no longer matches" : "no longer match"} what the form writes, so {card.outside.length === 1 ? "it is" : "they are"} shown as {card.outside.length === 1 ? "an ordinary item" : "ordinary items"}. Change it in the terminal.</p>
		{/if}
	</div>
{/if}
