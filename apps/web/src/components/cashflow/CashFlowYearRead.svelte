<script lang="ts">
import type { ProjectionRun } from "../../lib/contract"
import type { ItemNames } from "../../lib/view/item-names"
import CashFlowBody from "./CashFlowBody.svelte"
import CashFlowFocus from "./CashFlowFocus.svelte"

interface Props {
	/** The read's run: every Reporting year, from the month the viewer chose. */
	run: ProjectionRun
	/** The viewing month the page shows, `YYYY-MM`. */
	month: string
	/** The plan's names by id, for the diagram's labels. */
	names: ItemNames
	/** The month the Reporting years start in. */
	yearStart?: number | undefined
}

/** A Reporting year read live, drawn as the Snapshot's Year view draws its own years. */
let { run, month, names, yearStart = 1 }: Props = $props()
</script>

<CashFlowFocus {run} {month} {yearStart} />
<CashFlowBody {run} {month} {names} {yearStart} />
