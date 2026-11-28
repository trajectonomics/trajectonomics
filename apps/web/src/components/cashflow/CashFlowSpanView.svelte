<script lang="ts">
import { untrack } from "svelte"
import { breakdownReads } from "../../client/breakdown-reads.svelte.js"
import { editSession } from "../../client/edit.svelte.js"
import { currentSearch } from "../../client/location.svelte.js"
import { preferences } from "../../client/preferences.svelte.js"
import type { ProjectionRun } from "../../lib/contract"
import { formatMonth } from "../../lib/format/date"
import { SNAPSHOT_YEAR_START } from "../../lib/snapshot/breakdown"
import { cashflowAt, cashflowSource, spanLine, viewedMonth } from "../../lib/view/cashflow/at"
import { monthReadBlock } from "../../lib/view/cashflow/month-read"
import { monthStrip } from "../../lib/view/cashflow/month-strip"
import { monthSpans } from "../../lib/view/cashflow/span"
import type { ItemNames } from "../../lib/view/item-names"
import EmptyState from "../ui/EmptyState.svelte"
import ReadView from "../ui/ReadView.svelte"
import CashFlowBody from "./CashFlowBody.svelte"
import CashFlowFocus from "./CashFlowFocus.svelte"
import CashFlowMonthRead from "./CashFlowMonthRead.svelte"
import CashFlowReadNotice from "./CashFlowReadNotice.svelte"
import MonthFocus from "./MonthFocus.svelte"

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
const shown = $derived(formatMonth(viewed))
const block = $derived(request === null ? null : monthReadBlock(entry, viewed))
const at = $derived(source.kind === "read" ? null : cashflowAt(run, run, "month", month))
const span = $derived(at === null ? null : at.span)
const line = $derived(at === null ? "" : spanLine(at))
const months = $derived(monthSpans(run))
const slots = $derived(
	span === null
		? []
		: monthStrip(
				months,
				span.year,
				SNAPSHOT_YEAR_START,
				span.month ?? "",
				run.currency,
				preferences.hidden,
			),
)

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
	if (request !== null) void breakdownReads.retry(request, editSession.token, currentSearch())
}
</script>

<div class="space-y-8">
	{#if view === "year"}
		<CashFlowFocus {run} {month} />
		<CashFlowBody {run} {month} {names} />
	{:else if block !== null}
		{#if block.kind === "status" || block.kind === "failed"}
			<CashFlowReadNotice {block} onRetry={retry} />
		{:else if block.kind === "read"}
			<ReadView read={block.read} label={`Cash flow of ${name}`}>
				{#snippet children()}{/snippet}
			</ReadView>
		{:else}
			<CashFlowMonthRead {run} rows={block.read.data} {month} {names} />
		{/if}
	{:else if span === null}
		<EmptyState title="No month to show" />
	{:else}
		<div>
			<MonthFocus {span} name={shown} {slots} currency={run.currency} hidden={preferences.hidden} {months} />
			<p class="mt-2 text-sm text-muted-foreground">{line}</p>
		</div>
		<CashFlowBody {run} {month} {names} {span} name={shown} unit="month" />
	{/if}
</div>
