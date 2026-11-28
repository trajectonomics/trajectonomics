<script lang="ts">
import { orderSource, removeSource, routing } from "../../client/routing.svelte.js"
import { formatMoney } from "../../lib/format"
import { ILLIQUID_NOTE } from "../../lib/view/routing/accounts"
import type { RoutingContext } from "../../lib/view/routing/context"
import { targetNote } from "../../lib/view/routing/echo"
import { drawnFigure } from "../../lib/view/routing/figures"
import { routingSectionIcon } from "../../lib/view/routing/icons"
import { sameOrder } from "../../lib/view/routing/order"
import { rowRefusal } from "../../lib/view/routing/shown"
import { strandedFloors } from "../../lib/view/routing/withdraw"
import { entryWords, plainText } from "../../lib/view/routing/words"
import ActionRefusal from "../ui/ActionRefusal.svelte"
import AddButton from "./AddButton.svelte"
import EntryForm from "./EntryForm.svelte"
import FigureChart from "./FigureChart.svelte"
import LockedNote from "./LockedNote.svelte"
import ReorderList from "./ReorderList.svelte"
import RoutingDrawer from "./RoutingDrawer.svelte"
import RowButtons from "./RowButtons.svelte"
import SectionFrame from "./SectionFrame.svelte"
import Sentence from "./Sentence.svelte"

interface Props {
	ctx: RoutingContext
}

let { ctx }: Props = $props()
let drawer = $state<{ index: number | null; trying: boolean } | null>(null)
/** The entries as the session shows them, which the rows, the drawers that try and the figures read. */
const entries = $derived(ctx.shown.cashflow?.withdraw ?? [])
const locked = $derived(!sameOrder(entries, ctx.doc.cashflow?.withdraw ?? []))
const drawn = $derived(ctx.run === undefined ? null : drawnFigure(ctx.run, entries, ctx.names))
const list = (items: readonly unknown[]) => ({ kind: "list", list: "withdraw", items }) as const
const without = (index: number) => list(entries.filter((_, at) => at !== index))
</script>

<SectionFrame icon={routingSectionIcon("withdraw")} id="withdraw" title="When money is short" intro={`When spending is more than comes in, money is taken from the accounts in this order. A floor keeps a reserve in an account until the entries after it are used. ${ILLIQUID_NOTE}`}>
	{#key JSON.stringify(entries)}
	<ReorderList items={entries} {locked} editable={ctx.editable} busy={false} rule={() => null}
		labelOf={(_entry, order, at) => plainText(entryWords(order, at, ctx.names), formatMoney)}
		refused={(at) => (drawer === null ? rowRefusal(routing.place, routing.message, "withdraw", at) : undefined)}
		onSave={(order) => routing.save(ctx, list(order), orderSource("withdraw"))} onTry={(order) => void routing.tryIt(ctx, list(order))}>
		{#snippet row(_entry, at, order)}
			<Sentence parts={entryWords(order, at, ctx.names)} currency={ctx.doc.currency} />
			{#if sameOrder(order, entries)}
				{@const echo = targetNote(ctx.run, "withdraw", at)}
				{#if echo}<span class="block text-xs text-muted-foreground"><Sentence parts={echo} currency={ctx.doc.currency} /></span>{/if}
			{/if}
			{#if strandedFloors(order).includes(at)}
				<span class="block text-xs text-muted-foreground">No later entry takes the rest of this account, so the money under its floor is never used.</span>
			{/if}
		{/snippet}
		{#snippet buttons(_entry, saved, shown)}
			<RowButtons label={`entry ${shown + 1}`} busy={false} {locked} onEdit={() => (drawer = { index: saved, trying: false })}
				onTry={() => (drawer = { index: saved, trying: true })} onRemove={() => routing.save(ctx, without(saved), removeSource("withdraw", saved))} onTryRemove={() => routing.tryIt(ctx, without(saved))} />
			<ActionRefusal source={removeSource("withdraw", saved)} onRow={routing.onRow(ctx)} />
		{/snippet}
		{#snippet refusal()}<ActionRefusal source={orderSource("withdraw")} onRow={routing.onRow(ctx)} />{/snippet}
	</ReorderList>
	{/key}
	<LockedNote {locked} />
	{#if ctx.editable}<AddButton label="Add an entry" onclick={() => (drawer = { index: null, trying: locked })} />{/if}
	{#snippet figure()}<FigureChart label="Money each entry drew, by year" figure={drawn} empty="Nothing was drawn from an account in this run." />{/snippet}
</SectionFrame>
<RoutingDrawer open={drawer !== null} title={drawer?.index === null ? "Add an entry" : "Change an entry"} onClose={() => (drawer = null)}>
	{#if drawer !== null}<EntryForm {ctx} index={drawer.index} tryValue={drawer.trying} onDone={() => (drawer = null)} />{/if}
</RoutingDrawer>
