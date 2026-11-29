<script lang="ts">
import { untrack } from "svelte"
import { breakdownReads } from "../../client/breakdown-reads.svelte.js"
import { editSession } from "../../client/edit.svelte.js"
import { currentSearch } from "../../client/location.svelte.js"
import type { ProjectionRun } from "../../lib/contract"
import { cashflowSource, viewedMonth } from "../../lib/view/cashflow/at"
import { readBlock } from "../../lib/view/cashflow/span-read"
import type { ItemNames } from "../../lib/view/item-names"
import ReadView from "../ui/ReadView.svelte"
import CashFlowBody from "./CashFlowBody.svelte"
import CashFlowFocus from "./CashFlowFocus.svelte"
import CashFlowMonthRead from "./CashFlowMonthRead.svelte"
import CashFlowReadNotice from "./CashFlowReadNotice.svelte"
import CashFlowYearRead from "./CashFlowYearRead.svelte"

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
	/** The month the Reporting years start in. */
	yearStart: number
}

/** The focus and body of the chosen span, from the Snapshot or a live read, in either view. */
let { run, name, view, month, names, yearStart }: Props = $props()
const source = $derived(cashflowSource(run, name, view, month, yearStart))
const request = $derived(source.kind === "read" ? source.request : null)
const entry = $derived(request === null ? undefined : breakdownReads.entry(request))
const viewed = $derived(viewedMonth(run, view, month).month)
// In Year view one finished read states every year of the same plan and start (web ADR 0036, §6).
const held = $derived(
	request !== null && view === "year"
		? breakdownReads.doneFor(request.plan, request.yearStart)
		: null,
)
const reusable = $derived(held?.ok ? held : null)
const block = $derived(request === null ? null : readBlock(entry, viewed, reusable))
let notice = $state<HTMLDivElement | undefined>(undefined)

// The page's one caller of `load`: a change of year, of session token or of address starts the read.
$effect(() => {
	if (request === null) return
	if (held !== null) return
	const { plan, yearStart: start, year } = request
	const token = editSession.token
	const search = currentSearch()
	// `load` reads and writes the cache itself; only the request, the token and the address restart it.
	untrack(() => void breakdownReads.load({ plan, yearStart: start, year }, token, search))
})

/** A failure that may be retried asks the same year again. */
function retry(): void {
	// Try again removes its own button: focus moves to the read's wrapper, which stays through every state of the read.
	notice?.focus()
	if (request !== null) void breakdownReads.retry(request, editSession.token, currentSearch())
}
</script>

<div class="space-y-8">
	{#if block !== null}
		<!-- Focus lands here after Try again, and stays through loading, failure and the figures. -->
		<div
			bind:this={notice}
			data-cashflow-read
			tabindex="-1"
			class="space-y-8 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
		>
			{#if block.kind === "status" || block.kind === "notInDemo" || block.kind === "failed"}
				<CashFlowReadNotice {block} {run} {month} onRetry={retry} />
			{:else if block.kind === "refused"}
				<ReadView read={block.read} label={`Cash flow of ${name}`}>
					{#snippet children()}{/snippet}
				</ReadView>
			{:else if view === "year"}
				<CashFlowYearRead run={block.read.data} {month} {names} {yearStart} />
			{:else}
				<CashFlowMonthRead {run} rows={block.read.data} {month} {names} {yearStart} />
			{/if}
		</div>
	{:else if view === "year"}
		<CashFlowFocus {run} {month} {yearStart} />
		<CashFlowBody {run} {month} {names} {yearStart} />
	{:else}
		<CashFlowMonthRead {run} rows={run} {month} {names} {yearStart} />
	{/if}
</div>
