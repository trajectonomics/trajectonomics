<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import type { ProjectionRun } from "../../lib/contract"
import { formatMonth } from "../../lib/format/date"
import { SNAPSHOT_YEAR_START } from "../../lib/snapshot/breakdown"
import { cashflowAt, cashflowSource, spanLine } from "../../lib/view/cashflow/at"
import { monthStrip } from "../../lib/view/cashflow/month-strip"
import { monthSpans } from "../../lib/view/cashflow/span"
import type { ItemNames } from "../../lib/view/item-names"
import EmptyState from "../ui/EmptyState.svelte"
import CashFlowBody from "./CashFlowBody.svelte"
import CashFlowFocus from "./CashFlowFocus.svelte"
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

/** The focus and body of the chosen span: a Reporting year, or the viewing month of the Snapshot's first year. */
let { run, name, view, month, names }: Props = $props()
const source = $derived(cashflowSource(run, name, view, month, SNAPSHOT_YEAR_START))
const at = $derived(view === "month" ? cashflowAt(run, run, "month", month) : null)
const span = $derived(at === null ? null : at.span)
const shown = $derived(span === null ? "" : formatMonth(span.month ?? ""))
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
</script>

<div class="space-y-8">
	{#if view === "year"}
		<CashFlowFocus {run} {month} />
		<CashFlowBody {run} {month} {names} />
	{:else if source.kind === "read"}
		<p class="text-sm text-muted-foreground">
			The months of {source.request.year} are not in these figures yet.
		</p>
	{:else if span === null}
		<EmptyState title="No month to show" />
	{:else}
		<div>
			<MonthFocus
				{span}
				name={shown}
				{slots}
				currency={run.currency}
				hidden={preferences.hidden}
				{months}
			/>
			<p class="mt-2 text-sm text-muted-foreground">{line}</p>
		</div>
		<CashFlowBody {run} {month} {names} {span} name={shown} unit="month" />
	{/if}
</div>
