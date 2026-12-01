<script lang="ts">
import type { TaxFigure as Figure } from "../../lib/view/start/tax-figure"
import { TAX_WORDS, taxDue } from "../../lib/view/start/tax-words"
import TaxIncomeBar from "../tax/TaxIncomeBar.svelte"

interface Props {
	/** The first full year's due per Return, and whether one owes nothing. */
	figure: Figure
}

let { figure }: Props = $props()
</script>

<!-- The CLI's first full tax year: its line, then each Return's own bar and due. Nothing is added together. -->
<div class="space-y-3" data-tax-figure>
	<p class="text-sm font-semibold">{figure.line}</p>
	<div class="space-y-4">
		{#each figure.rows as row (row.key)}
			<div class="space-y-1">
				<div class="flex items-center justify-between gap-3 text-sm">
					<span>{row.name}</span>
					<span title={row.due}>{row.noTax ? TAX_WORDS.taxNoTax : `฿${taxDue(row.due)}`}</span>
				</div>
				{#if row.bar}<TaxIncomeBar bar={row.bar} currency={row.currency} />{/if}
			</div>
		{/each}
	</div>
	{#if figure.mayFile}<p class="text-xs text-muted-foreground">{TAX_WORDS.taxMayFile}</p>{/if}
</div>
