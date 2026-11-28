<script lang="ts">
import type { ProjectionRun } from "../../lib/contract"
import { SNAPSHOT_YEAR_START } from "../../lib/snapshot/breakdown"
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
}

/** The section totals of the Reporting year the viewing month holds, beside the baseline's same year. */
let { lens, baseline, month }: Props = $props()
const compared = $derived(
	lens.run === null ? null : comparedSpan(lens.run, baseline, "year", month, SNAPSHOT_YEAR_START),
)
</script>

{#if compared !== null && "whatIf" in compared}
	<WhatIfPanel
		plan={lens.plan}
		intro={`The cash flow of ${yearName(compared.whatIf, SNAPSHOT_YEAR_START)} with the session's changes.`}
	>
		<FigureList triples={spanTriples(compared.whatIf, compared.baseline)} />
	</WhatIfPanel>
{:else if compared !== null && "otherYear" in compared}
	<WhatIfPanel
		plan={lens.plan}
		intro={`This what-if compares calendar years, and the months of ${compared.otherYear}.`}
	>
		{#snippet children()}{/snippet}
	</WhatIfPanel>
{/if}
