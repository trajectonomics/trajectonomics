<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import type { ProjectionRun } from "../../lib/contract"
import { formatMonth } from "../../lib/format/date"
import { SNAPSHOT_YEAR_START } from "../../lib/snapshot/breakdown"
import { cashflowAt, spanLine } from "../../lib/view/cashflow/at"
import { monthStrip } from "../../lib/view/cashflow/month-strip"
import { monthSpans } from "../../lib/view/cashflow/span"
import type { ItemNames } from "../../lib/view/item-names"
import EmptyState from "../ui/EmptyState.svelte"
import CashFlowBody from "./CashFlowBody.svelte"
import MonthFocus from "./MonthFocus.svelte"

interface Props {
	/** The Snapshot's run: its dates and currency place the month's figures. */
	run: ProjectionRun
	/** The rows the month comes from: a live read's run, or the Snapshot's run itself. */
	rows: ProjectionRun
	/** The viewing month the page shows, `YYYY-MM`. */
	month: string
	/** The plan's names by id: its Accounts', and the labels its document states for its Flows. */
	names: ItemNames
}

/** One month's focus, strip, span line and body, from the Snapshot or from a live read. */
let { run, rows, month, names }: Props = $props()
const at = $derived(cashflowAt(rows, run, "month", month))
const span = $derived(at === null ? null : at.span)
const shown = $derived(span === null ? "" : formatMonth(span.month ?? ""))
const line = $derived(at === null ? "" : spanLine(at))
const months = $derived(monthSpans(rows))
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

{#if span === null}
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
	<CashFlowBody run={rows} {month} {names} {span} name={shown} unit="month" />
{/if}
