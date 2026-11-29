<script lang="ts">
import type { IncomeBar, IncomeBarKey } from "../../lib/view/tax/income-bar"
import Money from "../ui/Money.svelte"

interface Props {
	bar: IncomeBar
	currency: string
}

let { bar, currency }: Props = $props()

const COLOURS: Readonly<Record<IncomeBarKey, string>> = {
	expenses: "bg-chart-2 print:bg-foreground/40",
	allowances: "bg-chart-3 print:bg-foreground/50",
	taxable: "bg-chart-1 print:bg-foreground/60",
}

const taxable = $derived(bar.parts.find((part) => part.key === "taxable"))
const tax = $derived(bar.tax)
</script>

<!-- One income bar: what was taken off assessable income, and the tax under the taxable part. -->
<div data-tax-income-bar aria-hidden="true" class="space-y-1">
	{#if taxable}
		<div class="text-right text-xs">Taxable income <Money amount={taxable.amount} {currency} compact /></div>
	{/if}
	<div class="relative h-8 overflow-hidden rounded-sm bg-muted print:bg-foreground/30">
		{#each bar.parts as part (part.key)}
			<div
				data-part={part.key}
				class="absolute inset-y-0 {COLOURS[part.key]}"
				style:left={`${part.start}%`}
				style:width={`${part.width}%`}
			></div>
		{/each}
	</div>
	<div class={tax.side === "under" ? "relative h-8" : "relative h-5"}>
		<div
			data-tax-bar
			class="absolute top-0 h-3 rounded-sm bg-chart-4 print:bg-foreground/70"
			style:left={`${tax.start}%`}
			style:width={`${tax.width}%`}
		></div>
		<span
			data-tax-label
			class={tax.side === "under" ? "absolute top-4 text-xs leading-3 whitespace-nowrap" : "absolute top-0 text-xs leading-3 whitespace-nowrap"}
			style:left={tax.side === "after" ? `calc(${tax.labelAt}% + 6px)` : tax.side === "under" ? `${tax.labelAt}%` : undefined}
			style:right={tax.side === "before" ? `calc(100% - ${tax.labelAt}% + 6px)` : undefined}
		>
			Tax <Money amount={tax.amount} {currency} compact />
		</span>
	</div>
</div>
