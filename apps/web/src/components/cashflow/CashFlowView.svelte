<script lang="ts">
import { currentItemNames } from "../../client/item-names.svelte.js"
import { whatIfSession } from "../../client/what-if.svelte.js"
import type { ProjectionRun, Read } from "../../lib/contract"
import { hasReporting } from "../../lib/view/cashflow/cashflow"
import { chooseScenario } from "../../lib/view/plan"
import EmptyState from "../ui/EmptyState.svelte"
import ReadView from "../ui/ReadView.svelte"
import CashFlowWhatIf from "../what-if/CashFlowWhatIf.svelte"
import CashFlowSpanView from "./CashFlowSpanView.svelte"

interface Props {
	/** The Scenarios the Snapshot planned, main first; the plan switcher's choices. */
	names: readonly string[]
	/** The projection Reads of the Snapshot, by Scenario name. */
	projections: Readonly<Record<string, Read<ProjectionRun>>>
	/** The Scenario the plan switcher shows. An unknown one shows the first. */
	scenario: string
	/** The viewing month the page shows, `YYYY-MM`. */
	month: string
	/** The length of the span the page shows, from `?cash=`. */
	view?: "year" | "month" | undefined
	/** The month the Reporting years start in, from the viewer's setting and the Demo's rule. */
	yearStart?: number | undefined
}

/** The cash flow of the selected Scenario. The Scenario comes from the plan switcher, the month from the address bar. */
let {
	names: planNames,
	projections,
	scenario,
	month,
	view = "year",
	yearStart = 1,
}: Props = $props()
const name = $derived(chooseScenario(planNames, scenario))
const read = $derived(name === null ? undefined : projections[name])
const names = $derived(currentItemNames())
</script>

{#if name === null || read === undefined}
	<EmptyState title="No plan to show" />
{:else if read.ok && !hasReporting(read)}
	<EmptyState title={`No cash flow for ${name}`}>
		<p>These figures hold no yearly breakdown. Write them again with this version of traj.</p>
	</EmptyState>
{:else}
	{@const lens = whatIfSession.lensFor(name)}
	<div class="space-y-8">
		{#if lens}<CashFlowWhatIf {lens} baseline={read.ok ? read.data : null} {month} {view} {yearStart} />{/if}
		<ReadView {read} label={`Cash flow of ${name}`}>
			{#snippet children(run)}
				<CashFlowSpanView {run} name={name ?? ""} {view} {month} {names} {yearStart} />
			{/snippet}
		</ReadView>
	</div>
{/if}
