<script lang="ts">
import type { FlowCard } from "../../lib/view/plan-items/flows"
import { type MarkMap, NO_MARKS } from "../../lib/view/what-if/items"
import CompactAdd from "./CompactAdd.svelte"
import CompactItem from "./CompactItem.svelte"

interface Props {
	cards: readonly FlowCard[]
	/** What the What-if session changes in each card, by item id: the baseline struck through, or off. */
	marks?: MarkMap
	currency: string
	editable: boolean
	/** The words of the dashed card that adds one; absent when the list draws none. */
	addNoun?: string | undefined
	onAdd?: (() => void) | undefined
	onOpen: (id: string) => void
}

/** The Plan's compact grid of Flows: one small button per Flow, and the dashed card that adds one. */
let { cards, marks = {}, currency, editable, addNoun, onAdd, onOpen }: Props = $props()
</script>

<ul class="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3">
	{#each cards as card (card.id)}
		{@const mark = marks[card.id] ?? NO_MARKS}
		{@const changed =
			Object.keys(mark.was).some((field) => field !== "amount") ||
			(mark.was.amount !== undefined && card.amount === null)}
		<CompactItem
			kind="flow"
			id={card.id}
			amount={card.amount}
			text={card.amount === null ? (card.ruleShare ?? "computed") : null}
			line={card.compactLine}
			{currency}
			off={mark.off}
			was={card.amount === null ? undefined : mark.was.amount}
			{changed}
			onOpen={() => onOpen(card.id)}
		/>
	{/each}
	{#if addNoun !== undefined}
		<CompactAdd noun={addNoun} {editable} onOpen={() => onAdd?.()} />
	{/if}
</ul>
