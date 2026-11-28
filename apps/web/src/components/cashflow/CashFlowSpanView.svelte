<script lang="ts">
import { untrack } from "svelte"
import { breakdownReads } from "../../client/breakdown-reads.svelte.js"
import { editSession } from "../../client/edit.svelte.js"
import { currentSearch } from "../../client/location.svelte.js"
import type { ProjectionRun } from "../../lib/contract"
import { SNAPSHOT_YEAR_START } from "../../lib/snapshot/breakdown"
import { cashflowSource, viewedMonth } from "../../lib/view/cashflow/at"
import { monthReadBlock } from "../../lib/view/cashflow/month-read"
import type { ItemNames } from "../../lib/view/item-names"
import ReadView from "../ui/ReadView.svelte"
import CashFlowBody from "./CashFlowBody.svelte"
import CashFlowFocus from "./CashFlowFocus.svelte"
import CashFlowMonthRead from "./CashFlowMonthRead.svelte"
import CashFlowReadNotice from "./CashFlowReadNotice.svelte"

interface Props {
	/** The projection run of the Scenario the page shows. */
	run: ProjectionRun
	/** The Scenario's name, for the source's breakdown request. */
	name: string
	/** The length of the span the page shows. */
	view: "year" | "month"
	/** The viewing month the page shows, `YYYY-MM`. */
	month: string
	/** The plan's names by id: its Accounts', and the labels its document states for its Flows. */
	names: ItemNames
}

/** The focus and body of the chosen span: a Reporting year, or the viewing month from here or a live read. */
let { run, name, view, month, names }: Props = $props()
const source = $derived(cashflowSource(run, name, view, month, SNAPSHOT_YEAR_START))
const request = $derived(source.kind === "read" ? source.request : null)
const entry = $derived(request === null ? undefined : breakdownReads.entry(request))
const viewed = $derived(viewedMonth(run, "month", month).month)
const block = $derived(request === null ? null : monthReadBlock(entry, viewed))
let notice = $state<HTMLDivElement | undefined>(undefined)

// The page's one caller of `load`: a change of year, of session token or of address starts the read.
$effect(() => {
	if (request === null) return
	const { plan, yearStart, year } = request
	const token = editSession.token
	const search = currentSearch()
	// `load` reads and writes the cache itself; only the request, the token and the address restart it.
	untrack(() => void breakdownReads.load({ plan, yearStart, year }, token, search))
})

/** A failure that may be retried asks the same year again. */
function retry(): void {
	// Try again removes its own button: move focus to the wrapper first so it never falls to <body>.
	notice?.focus()
	if (request !== null) void breakdownReads.retry(request, editSession.token, currentSearch())
}
</script>

<div class="space-y-8">
	{#if view === "year"}
		<CashFlowFocus {run} {month} />
		<CashFlowBody {run} {month} {names} />
	{:else if block !== null}
		{#if block.kind === "status" || block.kind === "failed"}
			<!-- The only outline-none here: a non-interactive tabindex="-1" wrapper that takes focus when
			     Try again removes its button, so focus does not fall to <body>. The button keeps its ring. -->
			<div bind:this={notice} data-cashflow-read tabindex="-1" class="focus:outline-none">
				<CashFlowReadNotice {block} onRetry={retry} />
			</div>
		{:else if block.kind === "refused"}
			<ReadView read={block.read} label={`Cash flow of ${name}`}>
				{#snippet children()}{/snippet}
			</ReadView>
		{:else}
			<CashFlowMonthRead {run} rows={block.read.data} {month} {names} />
		{/if}
	{:else}
		<CashFlowMonthRead {run} rows={run} {month} {names} />
	{/if}
</div>
