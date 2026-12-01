<script lang="ts">
import type { TaxFigure as Figure } from "../../lib/view/start/tax-figure"
import { TAX_WORDS } from "../../lib/view/start/tax-words"
import TaxFigureBar from "./TaxFigureBar.svelte"

interface Props {
	/** The first full year's due per Return, its legend, and whether one owes nothing. */
	figure: Figure
}

let { figure }: Props = $props()
/** The colour of each legend word; the figure leaves "tax" out when no Return owes. */
const COLOURS: Readonly<Record<string, string>> = {
	[TAX_WORDS.taxLegend[0]]: "bg-chart-2 print:bg-foreground/40",
	[TAX_WORDS.taxLegend[1]]: "bg-chart-3 print:bg-foreground/50",
	[TAX_WORDS.taxLegend[2]]: "bg-chart-1 print:bg-foreground/60",
	[TAX_WORDS.taxLegend[3]]: "bg-chart-4 print:bg-foreground/70",
}
</script>

<!-- The CLI's first full tax year: its line states each due once, then each Return draws its income bar. -->
<div class="space-y-3" data-tax-figure>
	<p class="text-sm font-semibold">{figure.line}</p>
	<div class="space-y-2">
		{#each figure.rows as row (row.key)}
			<div class="flex items-center gap-2">
				<span class="w-16 shrink-0 truncate text-xs">{row.name}</span>
				<span class="min-w-0 flex-1"
					>{#if row.bar}<TaxFigureBar bar={row.bar} />{/if}</span
				>
			</div>
		{/each}
	</div>
	<div
		data-tax-legend
		class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"
	>
		{#each figure.legend as word, index (word)}
			{#if index > 0}<span aria-hidden="true">{" · "}</span>{/if}
			<span class="flex items-center gap-1"
				><span aria-hidden="true" class="size-2 rounded-sm {COLOURS[word] ?? ""}"></span>{word}</span
			>
		{/each}
	</div>
	{#if figure.mayFile}<p class="text-xs text-muted-foreground">{TAX_WORDS.taxMayFile}</p>{/if}
</div>
