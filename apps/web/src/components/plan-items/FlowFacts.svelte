<script lang="ts">
import type { FlowCard } from "../../lib/view/plan-items/flows"
import type { ItemMarks } from "../../lib/view/what-if/items"
import Sentence from "../routing/Sentence.svelte"
import WasText from "../what-if/WasText.svelte"

interface Props {
	card: FlowCard
	/** What the What-if session changes in the card: the baseline's text struck through, or off. */
	mark: ItemMarks
	currency: string
}

/** The rows under a Flow's amount: its dates, growth, category or earned share, and employer share. */
let { card, mark, currency }: Props = $props()
</script>

<dl class="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
	<dt class="text-muted-foreground">{card.startLabel}</dt>
	<dd class="wrap-anywhere"><Sentence parts={card.start.parts} {currency} /><WasText was={mark.was.start} />{#if card.startAnchor !== null} <span class="block text-xs text-muted-foreground">{card.startAnchor}</span>{/if}</dd>
	{#if card.end !== null || mark.was.end !== undefined}
		<dt class="text-muted-foreground">Ends</dt>
		<dd class="wrap-anywhere">{#if card.end !== null}<Sentence parts={card.end.parts} {currency} />{:else}none{/if}{#if mark.was.end}<WasText was={mark.was.end} />{/if}{#if card.endAnchor !== null} <span class="block text-xs text-muted-foreground">{card.endAnchor}</span>{/if}</dd>
	{/if}
	<dt class="text-muted-foreground">Growth</dt>
	<dd>{card.growth}<WasText was={mark.was.growth} /></dd>
	{#if card.category !== null}
		<dt class="text-muted-foreground">Category</dt>
		<dd>{card.category}</dd>
	{/if}
	{#if card.earned !== null}
		<dt class="text-muted-foreground">Income</dt>
		<dd>{card.earned}</dd>
	{/if}
	{#if card.employer !== null}
		<dt class="text-muted-foreground">Employer</dt>
		<dd>{card.employer}<WasText was={mark.was.employer} /></dd>
	{/if}
</dl>
