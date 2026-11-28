<script lang="ts">
import { currentItemNames } from "../../client/item-names.svelte.js"
import { whatIfSession } from "../../client/what-if.svelte.js"
import type { ProjectionRun, Read } from "../../lib/contract"
import { hasReporting } from "../../lib/view/cashflow/cashflow"
import { chooseScenario } from "../../lib/view/plan"
import EmptyState from "../ui/EmptyState.svelte"
import ReadView from "../ui/ReadView.svelte"
import CashFlowWhatIf from "../what-if/CashFlowWhatIf.svelte"
import CashFlowBody from "./CashFlowBody.svelte"
import CashFlowFocus from "./CashFlowFocus.svelte"

interface Props {
	/** The Scenarios the Snapshot planned, main first; the plan switcher's choices. */
	names: readonly string[]
	/** The projection Reads of the Snapshot, by Scenario name. */
	projections: Readonly<Record<string, Read<ProjectionRun>>>
	/** The Scenario the plan switcher shows. An unknown one shows the first. */
	scenario: string
	/** The viewing month the page shows, `YYYY-MM`. */
	month: string
}

/** The cash flow of the selected Scenario. The Scenario comes from the plan switcher, the month from the address bar. */
let { names: planNames, projections, scenario, month }: Props = $props()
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
		{#if lens}<CashFlowWhatIf {lens} baseline={read.ok ? read.data : null} {month} />{/if}
		<ReadView {read} label={`Cash flow of ${name}`}>
			{#snippet children(run)}
				<div class="space-y-8">
					<CashFlowFocus {run} {month} />
					<CashFlowBody {run} {month} {names} />
				</div>
			{/snippet}
		</ReadView>
	</div>
{/if}
