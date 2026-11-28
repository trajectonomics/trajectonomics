<script lang="ts">
import { whatIfSession } from "../../client/what-if.svelte.js"
import type { ProjectionChance, ProjectionRun, Read, ScenarioShow } from "../../lib/contract"
import { milestonePlanOf } from "../../lib/view/milestones/plan"
import { chooseScenario } from "../../lib/view/plan"
import EmptyState from "../ui/EmptyState.svelte"
import ReadView from "../ui/ReadView.svelte"
import MilestonesWhatIf from "../what-if/MilestonesWhatIf.svelte"
import WhatIfAbove from "../what-if/WhatIfAbove.svelte"
import MilestoneFocus from "./MilestoneFocus.svelte"
import MilestonesBody from "./MilestonesBody.svelte"

interface Props {
	/** The Scenarios the Snapshot planned, main first; the plan switcher's choices. */
	names: readonly string[]
	/** The projection Reads of the Snapshot, by Scenario name. */
	projections: Readonly<Record<string, Read<ProjectionRun>>>
	/** The `scenario show` Reads of the Snapshot, by Scenario name: the document and hashes the forms write with. */
	documents: Readonly<Record<string, Read<ScenarioShow>>>
	/** The chance Reads of the Snapshot, by Scenario name: one may state an age at the next milestone. */
	chances: Readonly<Record<string, Read<ProjectionChance>>>
	/** The Scenario the plan switcher selects. An unknown one shows the first. */
	scenario: string
	/** The Snapshot's As-of: the timeline starts here, and a new age condition is written with it. */
	asOf: string
	terms: string
	onTerms: (value: string) => void
	/** Whether the Edit controls show: the server answered a token, and the page is not the Demo snapshot. */
	editable: boolean
}

/** The milestones of the selected plan. The choice lives in the plan switcher, not on this page. */
let { names, projections, documents, chances, scenario, asOf, terms, onTerms, editable }: Props =
	$props()
const name = $derived(chooseScenario(names, scenario))
const read = $derived(name === null ? undefined : projections[name])
const chance = $derived(name === null ? undefined : chances[name])
const documentRead = $derived(name === null ? undefined : documents[name])
const plan = $derived(
	name === null || documentRead?.ok !== true
		? null
		: milestonePlanOf(name, documentRead.data, asOf),
)
</script>

{#if name === null || read === undefined}
	<EmptyState title="No plan to show milestones for" />
{:else}
	{@const lens = whatIfSession.lensFor(name)}
	<WhatIfAbove open={lens !== null}>
		{#snippet whatIf()}{#if lens}<MilestonesWhatIf {lens} />{/if}{/snippet}
		<ReadView {read} label={`Milestones of ${name}`}>
			{#snippet children(run)}
				<div class="space-y-8">
					<MilestoneFocus {run} {asOf} chance={chance?.ok === true ? chance.data : null} />
					<MilestonesBody {run} argv={read.argv} {terms} {onTerms} {plan} {editable} />
				</div>
			{/snippet}
		</ReadView>
	</WhatIfAbove>
{/if}
