<script lang="ts">
import { layoutFlow } from "../../lib/chart/flow"
import { layoutStack } from "../../lib/chart/flow-stack"
import type { ProjectionRun } from "../../lib/contract"
import { cashflowAt } from "../../lib/view/cashflow/at"
import { type SpanPick, sectionsOf, spanPickedKey } from "../../lib/view/cashflow/cashflow"
import { flowOf } from "../../lib/view/cashflow/cashflow-flow"
import { rowKeyOf } from "../../lib/view/cashflow/cashflow-labels"
import { type CashflowSpan, yearName } from "../../lib/view/cashflow/span"
import type { ItemNames } from "../../lib/view/item-names"
import EmptyState from "../ui/EmptyState.svelte"
import CashFlowTable from "./CashFlowTable.svelte"
import FlowDiagram from "./FlowDiagram.svelte"
import FlowProbe from "./FlowProbe.svelte"

interface Props {
	/** The projection run of the Scenario the page shows. */
	run: ProjectionRun
	/** The viewing month the page shows, `YYYY-MM`. */
	month: string
	/** The plan's names by id: its Accounts', and the labels its document states for its Flows. */
	names: ItemNames
	/** The span to draw when the view has already chosen one; else the Reporting year holding the month. */
	span?: CashflowSpan | undefined
	/** The name written on the diagram when a span is given. */
	name?: string | undefined
	/** The length of the span, in the table's caption. */
	unit?: "year" | "month" | undefined
	/** The month the Reporting years start in. */
	yearStart?: number | undefined
}

/** The chosen span's flow diagram and table of lines, or the Reporting year holding the viewing month. */
let {
	run,
	month,
	names,
	span: chosen,
	name: chosenName,
	unit = "year",
	yearStart = 1,
}: Props = $props()
/** The band the person picked, with the span it was picked in: a pick does not carry over to another span. */
let pickedIn: SpanPick | null = $state(null)
/** The page's one probe, outside the keyed diagram so a span change neither clears its widths nor adds an observer. */
let probe = $state<SVGTextElement | null>(null)

const at = $derived(cashflowAt(run, run, "year", month))
const span = $derived(chosen ?? (at === null ? null : at.span))
const name = $derived(chosenName ?? (span === null ? "" : yearName(span, yearStart)))
const flow = $derived(span === null ? null : flowOf(span, names))
const layout = $derived(flow === null ? null : layoutFlow(flow))
const stack = $derived(flow === null ? null : layoutStack(flow))
const sections = $derived(span === null ? [] : sectionsOf(span))
const picked = $derived(spanPickedKey(pickedIn, span?.key))

/** A pick selects its band and its row; a second pick on the same one clears it. */
function pick(band: string): void {
	const key = rowKeyOf(band)
	const shown = span?.key
	if (shown === undefined) return
	pickedIn = picked === key ? null : { span: shown, key }
}
</script>

{#if span === null}
	<EmptyState title="No year to show" />
{:else if span.lines.length === 0}
	<p class="text-sm text-muted-foreground">No money moves on these days.</p>
{:else if layout === null || stack === null}
	<EmptyState title="No year to show" />
{:else}
	<div class="space-y-6">
		<FlowProbe bind:text={probe} />
		{#key span.key}
			<FlowDiagram {probe} {layout} {stack} {picked} onPick={pick} label={`Cash flow, ${name}`} />
			<p class="text-sm text-muted-foreground">
				A refund is shown as money in, so the tax band is the tax paid, and the tax total is the tax paid
				less the refund.
			</p>
			<CashFlowTable {sections} {names} {picked} onPick={pick} {unit} />
		{/key}
	</div>
{/if}
