<script lang="ts">
import type { TaxPyramid } from "../../lib/view/tax/pyramid"

interface Props {
	pyramid: TaxPyramid
}

let { pyramid }: Props = $props()
</script>

<!-- The two rates the CLI stated for the year, stacked under the pyramid on a phone. -->
<div data-tax-pyramid-facts class="flex shrink-0 flex-col gap-1 text-sm sm:gap-3">
	{#if pyramid.topRate !== null}
		<p class="whitespace-nowrap">Top rate <span class="font-semibold tabular-nums">{pyramid.topRate}</span></p>
	{/if}
	{#if pyramid.share !== null}
		<p><span class="font-semibold tabular-nums">{pyramid.share}</span> of income paid in tax</p>
	{/if}
</div>
