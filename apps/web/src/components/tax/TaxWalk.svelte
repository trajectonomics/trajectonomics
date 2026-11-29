<script lang="ts">
import type { WalkLine } from "../../lib/view/tax"
import type { IncomeBar } from "../../lib/view/tax/income-bar"
import Money from "../ui/Money.svelte"
import TaxIncomeBar from "./TaxIncomeBar.svelte"

interface Props {
	lines: readonly WalkLine[]
	bar: IncomeBar | null
	currency: string
}

let { lines, bar, currency }: Props = $props()

const SWATCHES: Readonly<Record<string, string>> = {
	assessable:
		"size-3 shrink-0 rounded-sm border border-foreground/40 bg-muted print:border-foreground/60 print:bg-foreground/30",
	expenses: "size-3 shrink-0 rounded-sm bg-chart-2 print:bg-foreground/40",
	allowances: "size-3 shrink-0 rounded-sm bg-chart-3 print:bg-foreground/50",
	taxable: "size-3 shrink-0 rounded-sm bg-chart-1 print:bg-foreground/60",
	tax: "size-3 shrink-0 rounded-sm bg-chart-4 print:bg-foreground/70",
}
</script>

<!-- Income to tax: the bar first, then every exact CLI figure under it. -->
<section aria-labelledby="tax-walk-title" class="space-y-3">
	<h3 id="tax-walk-title" class="text-base font-semibold">From income to tax</h3>
	{#if bar}<TaxIncomeBar {bar} {currency} />{/if}
	<dl class="space-y-1 text-sm text-muted-foreground">
		{#each lines as line (line.key)}
			<div
				class="flex items-center justify-between gap-4 {line.key === 'taxable'
					? 'font-semibold text-foreground'
					: ''}"
			>
				<dt class="flex items-center gap-2">
					<span aria-hidden="true" class={SWATCHES[line.key] ?? ""}></span>
					{line.less ? "Less " : ""}{line.less ? line.label.toLowerCase() : line.label}
				</dt>
				<dd><Money amount={line.amount} {currency} /></dd>
			</div>
		{/each}
	</dl>
</section>
