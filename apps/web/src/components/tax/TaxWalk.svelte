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

<!-- How assessable income became taxable income: the picture first, then every exact CLI figure under it. -->
<section aria-labelledby="tax-walk-title" class="space-y-3">
	<h3 id="tax-walk-title" class="text-base font-semibold">From income to taxable income</h3>
	<TaxWaterfall {entries} {currency} />
	<dl class="space-y-1 text-sm text-muted-foreground">
		{#each lines as line (line.key)}
			<div class="flex justify-between gap-4 {line.key === 'taxable' ? 'font-semibold text-foreground' : ''}">
				<dt>{line.less ? "Less " : ""}{line.less ? line.label.toLowerCase() : line.label}</dt>
				<dd><Money amount={line.amount} {currency} /></dd>
			</div>
		{/each}
	</dl>
</section>
