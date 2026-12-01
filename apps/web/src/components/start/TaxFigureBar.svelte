<script lang="ts">
import type { IncomeBar, IncomeBarKey } from "../../lib/view/tax/income-bar"

interface Props {
	/** One Return's income bar: the CLI's walk, with its tax drawn under the taxable part. */
	bar: IncomeBar
}

let { bar }: Props = $props()
const COLOURS: Readonly<Record<IncomeBarKey, string>> = {
	expenses: "bg-chart-2 print:bg-foreground/40",
	allowances: "bg-chart-3 print:bg-foreground/50",
	taxable: "bg-chart-1 print:bg-foreground/60",
}
</script>

<!-- One income bar with no words: the picture's line already states the due, and the legend names each colour. A due
     above zero gets a fixed-size caret under its start, because the tax itself may be too thin to see. -->
<div data-tax-figure-bar aria-hidden="true" class="relative pb-1.5">
	<div class="relative h-6 overflow-hidden rounded-sm bg-muted print:bg-foreground/30">
		{#each bar.parts as part (part.key)}
			<div
				data-part={part.key}
				class="absolute inset-y-0 {COLOURS[part.key]}"
				style:left={`${part.start}%`}
				style:width={`${part.width}%`}
			></div>
		{/each}
		<div
			data-tax-bar
			class="absolute bottom-0 h-2 bg-chart-4 print:bg-foreground/70"
			style:left={`${bar.tax.start}%`}
			style:width={`${bar.tax.width}%`}
		></div>
	</div>
	{#if bar.tax.owes}
		<span
			data-tax-pointer
			class="absolute bottom-0 size-0 border-x-4 border-b-4 border-x-transparent border-b-chart-4 print:border-b-foreground/70"
			style:left={`calc(${bar.tax.start}% - 4px)`}
		></span>
	{/if}
</div>
