<script lang="ts">
import { untrack } from "svelte"
import { editSession } from "../../client/edit.svelte.js"
import { currentSearch } from "../../client/location.svelte.js"
import { canRetry } from "../../client/pnl-month-entries"
import { pnlMonths } from "../../client/pnl-months.svelte.js"
import type { Read, Snapshot } from "../../lib/contract"
import { pnlMonthView } from "../../lib/view/net-worth/pnl-month"
import type { PnlView } from "../../lib/view/overview/pnl"
import PnlCard from "./PnlCard.svelte"

interface Props {
	snapshot: Snapshot
	/** The viewing month the page shows, `YYYY-MM`. */
	month: string
}

let { snapshot, month }: Props = $props()
const state = $derived(pnlMonthView(snapshot, month, pnlMonths.loaded(month)))
/** A failed Read states no data, so it fits the card's prop without inventing any. */
function asPnl(read: Read<unknown>): Read<PnlView> {
	return read as Read<PnlView>
}

// The read is browser work: a change of month, of session token or of address starts it (web ADR 0033).
$effect(() => {
	if (state.kind === "none" || state.kind === "ok" || state.kind === "future") return
	const token = editSession.token
	const search = currentSearch()
	untrack(() => void pnlMonths.load(month, token, search))
})

/** A failure that may be retried asks the same month again. */
function retry(): void {
	void pnlMonths.retry(month, editSession.token, currentSearch())
}
</script>

{#if state.kind !== "none"}
	<PnlCard
		title={state.title}
		pnl={state.kind === "ok" ? state.read : state.kind === "failed" ? asPnl(state.read) : undefined}
		loading={state.kind === "loading"}
		note={state.kind === "future" ? state.note : null}
		onRetry={state.kind === "failed" && canRetry(pnlMonths.entry(month)) ? retry : null}
	/>
{/if}
