<script lang="ts">
import { currentItemNames } from "../../client/item-names.svelte.js"
import type { ProjectionRun } from "../../lib/contract"
import { yearLabel } from "../../lib/view/cashflow/cashflow"
import { cashflowYearAt } from "../../lib/view/cashflow/year"
import { cashflowTriples } from "../../lib/view/what-if/cashflow"
import type { WhatIfLens } from "../../lib/what-if/lens"
import FigureList from "./FigureList.svelte"
import WhatIfPanel from "./WhatIfPanel.svelte"

interface Props {
	lens: WhatIfLens
	/** The plan's own projection, for the baseline totals of the same year. */
	baseline: ProjectionRun | null
	/** The viewing month the page shows, `YYYY-MM`. */
	month: string
}

/** The section totals of the viewing month's roll-up in the what-if beside the baseline's. The CLI states no change for them. */
let { lens, baseline, month }: Props = $props()
const rollup = $derived(lens.run === null ? null : cashflowYearAt(lens.run, month).rollup)
const triples = $derived(
	lens.run === null || rollup === null ? [] : cashflowTriples(lens.run, baseline, rollup.index),
)
</script>

{#if rollup && triples.length > 0}
	<WhatIfPanel plan={lens.plan} intro={`The cash flow of ${yearLabel(rollup, currentItemNames().people)} with the session's changes.`}>
		<FigureList {triples} />
	</WhatIfPanel>
{/if}
