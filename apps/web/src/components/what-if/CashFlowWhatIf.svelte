<script lang="ts">
import { breakdownReads } from "../../client/breakdown-reads.svelte.js"
import type { ProjectionRun } from "../../lib/contract"
import { formatMonth } from "../../lib/format/date"
import { SNAPSHOT_YEAR_START } from "../../lib/snapshot/breakdown"
import { cashflowSource } from "../../lib/view/cashflow/at"
import { yearName } from "../../lib/view/cashflow/span"
import { comparedSpan, spanTriples } from "../../lib/view/what-if/cashflow"
import type { WhatIfLens } from "../../lib/what-if/lens"
import FigureList from "./FigureList.svelte"
import WhatIfPanel from "./WhatIfPanel.svelte"

interface Props {
	lens: WhatIfLens
	/** The plan's own projection, for the baseline totals of the same span. */
	baseline: ProjectionRun | null
	/** The viewing month the page shows, `YYYY-MM`. */
	month: string
	/** The length of the span the page compares. */
	view?: "year" | "month" | undefined
}

/** The section totals of the span the viewing month holds, beside the baseline's same span. */
let { lens, baseline, month, view = "year" }: Props = $props()
const source = $derived(
	baseline === null ? null : cashflowSource(baseline, lens.plan, view, month, SNAPSHOT_YEAR_START),
)
/** A month read live is the What-if's baseline; fetching it stays the span view's job. */
const readData = $derived.by(() => {
	if (source?.kind !== "read") return null
	const entry = breakdownReads.entry(source.request)
	if (entry === undefined || entry.status !== "done" || !entry.read.ok) return null
	return entry.read.data
})
const compared = $derived(
	lens.run === null
		? null
		: comparedSpan(lens.run, readData ?? baseline, view, month, SNAPSHOT_YEAR_START),
)
const intro = $derived(
	compared === null || !("whatIf" in compared)
		? ""
		: view === "month" && compared.whatIf.month !== null
			? `The cash flow of ${formatMonth(compared.whatIf.month)} with the session's changes.`
			: `The cash flow of ${yearName(compared.whatIf, SNAPSHOT_YEAR_START)} with the session's changes.`,
)
</script>

{#if compared !== null && "whatIf" in compared}
	<WhatIfPanel plan={lens.plan} {intro}>
		<FigureList triples={spanTriples(compared.whatIf, compared.baseline)} />
	</WhatIfPanel>
{:else if compared !== null && "otherYear" in compared}
	<WhatIfPanel
		plan={lens.plan}
		intro={`This what-if compares calendar years, and the months of ${compared.otherYear}.`}
	/>
{/if}
