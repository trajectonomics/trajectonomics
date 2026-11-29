<script lang="ts">
import type { WaterfallEntry } from "../../lib/chart/waterfall-types"
import type { WalkLine } from "../../lib/view/tax"
import Money from "../ui/Money.svelte"
import TaxWaterfall from "./TaxWaterfall.svelte"

interface Props {
	lines: readonly WalkLine[]
	entries: readonly WaterfallEntry[]
	currency: string
}

let { lines, entries, currency }: Props = $props()
</script>

<!-- How assessable income became taxable income: the picture first, every CLI figure kept in words for a screen reader. -->
<section aria-labelledby="tax-walk-title" class="space-y-3">
	<h3 id="tax-walk-title" class="text-base font-semibold">From income to taxable income</h3>
	<TaxWaterfall {entries} {currency} />
	<dl class="sr-only">
		{#each lines as line (line.key)}
			<div>
				<dt>{line.less ? "Less " : ""}{line.less ? line.label.toLowerCase() : line.label}</dt>
				<dd><Money amount={line.amount} {currency} /></dd>
			</div>
		{/each}
	</dl>
</section>
