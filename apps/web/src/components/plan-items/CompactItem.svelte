<script lang="ts">
import type { ItemKind } from "../../lib/view/item-names"
import type { IconName } from "../../lib/view/routes"
import type { Words } from "../../lib/view/words"
import Icon from "../ui/Icon.svelte"
import ItemName from "../ui/ItemName.svelte"
import Money from "../ui/Money.svelte"
import WasText from "../what-if/WasText.svelte"

interface Props {
	/** What kind of item the card is, for the words a Read states for its name. */
	kind: ItemKind
	/** The item's id in the plan, which a Read may name. */
	id: string
	/** The CLI's amount, drawn compact; null when the card states words in its place. */
	amount?: string | null
	/** Words in the amount's place, such as a spending rule's share. */
	text?: string | null
	/** The one muted line under the name, or "" for none. */
	line?: string
	currency?: string | undefined
	/** The item's icon before its name, or null for none. */
	icon?: IconName | null
	/** Whether the What-if session switches the item off: the card dims and says so. */
	off?: boolean
	/** The baseline's amount, which the session changed: struck through beside the what-if amount. */
	was?: string | Words | undefined
	/** Whether the session changes a field the card does not state, so the card says it changed. */
	changed?: boolean
	/** Opens the item's full card in the drawer; absent for a row the page cannot open, which draws no button. */
	onOpen?: (() => void) | undefined
}

/** One item as the Plan's compact card: its name and amount, and one line of what the full card states. */
let {
	kind,
	id,
	amount = null,
	text = null,
	line = "",
	currency,
	icon = null,
	off = false,
	was,
	changed = false,
	onOpen,
}: Props = $props()
const classes = $derived(
	`flex h-full w-full flex-col justify-start rounded-lg border border-border bg-transparent p-3 text-left${onOpen === undefined ? "" : " hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"}${off ? " opacity-60" : ""}`,
)
</script>

{#snippet face()}
	<span class="flex items-start justify-between gap-2">
		<span class="flex min-w-0 items-center gap-1.5 font-medium wrap-anywhere">
			{#if icon !== null}<Icon name={icon} class="size-4 shrink-0 text-accent" />{/if}
			<ItemName {kind} {id} />
		</span>
		<span class="shrink-0 text-sm">
			{#if amount !== null}
				<Money {amount} {currency} compact /><WasText {was} money={amount !== null && was !== ""} compact {currency} />
			{:else if text !== null}
				{text}
			{/if}
		</span>
	</span>
	{#if line !== ""}<span class="mt-1 block text-xs text-muted-foreground">{line}</span>{/if}
	{#if off || changed}
		<span class="mt-1 block text-xs text-muted-foreground">{off ? "Off in this what-if" : "Changed in this what-if"}</span>
	{/if}
{/snippet}

<li class="min-w-0">
	{#if onOpen === undefined}
		<div class={classes}>{@render face()}</div>
	{:else}
		<button
			type="button"
			aria-haspopup="dialog"
			data-plan-item
			onclick={onOpen}
			class={classes}
		>
			{@render face()}
		</button>
	{/if}
</li>
