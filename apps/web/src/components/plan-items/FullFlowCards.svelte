<script lang="ts">
import { currentItemText } from "../../client/item-names.svelte.js"
import { switchPathsOf } from "../../lib/view/plan-items/flow-switch"
import type { FlowCard } from "../../lib/view/plan-items/flows"
import { frequencyWords } from "../../lib/view/plan-items/frequency"
import { type MarkMap, NO_MARKS } from "../../lib/view/what-if/items"
import Icon from "../ui/Icon.svelte"
import ItemName from "../ui/ItemName.svelte"
import Money from "../ui/Money.svelte"
import ItemSwitch from "../what-if/ItemSwitch.svelte"
import WasText from "../what-if/WasText.svelte"
import FlowFacts from "./FlowFacts.svelte"
import { EDGE_CLASS } from "./kind-classes"

interface Props {
	cards: readonly FlowCard[]
	/** What the What-if session changes in each card, by item id: the baseline text struck through, or off. */
	marks?: MarkMap
	currency: string
	editable: boolean
	/** False on the drawer's face, which shows no Edit control: the form is right below it. */
	actions?: boolean
	onEdit: (id: string) => void
	/** The plan and the content hash the page read for it: the what-if switch names both. */
	plan: string
	contentHash: string
	onTry: (id: string) => void
}

/** The full cards of the Flows, as the pages of Income and Expenses draw them. */
let {
	cards,
	marks = {},
	currency,
	editable,
	actions = true,
	onEdit,
	plan,
	contentHash,
	onTry,
}: Props = $props()
</script>

<ul class="grid gap-3 sm:grid-cols-2">
	{#each cards as card (card.id)}
		{@const mark = marks[card.id] ?? NO_MARKS}
		{@const also = switchPathsOf(card).slice(1)}
		<li class="rounded-lg border border-border border-l-4 {EDGE_CLASS[card.tone]} bg-card p-4 {mark.off ? 'opacity-60' : ''}">
			<div class="flex items-start justify-between gap-3">
				<h2 class="flex min-w-0 items-center gap-1.5 font-semibold">
					{#if card.icon !== null}<Icon name={card.icon} class="icon-accent-on size-4 shrink-0" />{/if}
					<span class="min-w-0 break-all"><ItemName kind="flow" id={card.id} /></span>
				</h2>
				{#if actions && editable && card.editable}
					<button
						type="button"
						aria-label="Edit {currentItemText("flow", card.id)}"
						onclick={() => onEdit(card.id)}
						class="shrink-0 rounded-md border border-border px-2.5 py-1 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
					>
						Edit
					</button>
				{/if}
			</div>
			<p class="mt-2 text-lg">
				{#if card.amount !== null}
					<Money amount={card.amount} {currency} />
				{:else}
					<span class="text-muted-foreground">computed</span>
				{/if}
				<WasText was={mark.was.amount} money {currency} />
				<span class="ml-1 text-sm text-muted-foreground">{frequencyWords(card.frequency)}</span>
				{#if mark.was.frequency !== undefined}<WasText was={typeof mark.was.frequency === "string" ? frequencyWords(mark.was.frequency) : mark.was.frequency} />{/if}
			</p>
			<FlowFacts {card} {mark} {currency} />
			{#if editable && card.editable}
				<ItemSwitch {plan} {contentHash} path="flows.{card.id}" {also} label={currentItemText("flow", card.id)} onTry={() => onTry(card.id)} />
			{/if}
		</li>
	{/each}
</ul>
