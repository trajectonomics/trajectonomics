<script lang="ts">
import type { ProjectionRun } from "../../lib/contract"
import { formatMonth } from "../../lib/format/date"
import { yearName } from "../../lib/view/cashflow/span"
import { comparedSpan, spanTriples } from "../../lib/view/what-if/cashflow"
import { gapSentence } from "../../lib/view/what-if/words"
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
	/** The month the Reporting years start in. */
	yearStart: number
}

/** The section totals of the span the viewing month holds, beside the baseline's same span. */
let { lens, baseline, month, view = "year", yearStart }: Props = $props()
// ADR §5: the baseline is the same span of the Snapshot's run. The lens holds first-year months only,
// and so does the Snapshot, so a live read of another year's months must not become the baseline.
const compared = $derived(
	lens.run === null ? null : comparedSpan(lens.run, baseline, view, month, yearStart),
)
const gapIntro = $derived(compared !== null && !("whatIf" in compared) ? gapSentence(compared) : "")
const intro = $derived(
	compared === null || !("whatIf" in compared)
		? ""
		: view === "month" && compared.whatIf.month !== null
			? `The cash flow of ${formatMonth(compared.whatIf.month)} with the session's changes.`
			: `The cash flow of ${yearName(compared.whatIf, yearStart)} with the session's changes.`,
)
</script>

{#if compared !== null && "whatIf" in compared}
	<WhatIfPanel plan={lens.plan} {intro}>
		<FigureList triples={spanTriples(compared.whatIf, compared.baseline)} />
	</WhatIfPanel>
{:else if gapIntro !== ""}
	<WhatIfPanel plan={lens.plan} intro={gapIntro} />
{/if}
