<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import type { ProjectionRun } from "../../lib/contract"
import { milestoneView } from "../../lib/view/milestones/milestones"
import type { MilestonePlan } from "../../lib/view/milestones/plan"
import NetWorthChart from "../projection/NetWorthChart.svelte"
import EmptyState from "../ui/EmptyState.svelte"
import Provenance from "../ui/Provenance.svelte"
import MilestoneAdd from "./MilestoneAdd.svelte"
import MilestoneDrawer from "./MilestoneDrawer.svelte"
import MilestoneTimeline from "./MilestoneTimeline.svelte"
import UnreachedList from "./UnreachedList.svelte"

interface Props {
	run: ProjectionRun
	/** The argv of the Read the projection came from, for its command. */
	argv: readonly string[]
	terms: string
	onTerms: (value: string) => void
	/** The plan the controls write, or null when the page has no document to write. */
	plan?: MilestonePlan | null
	/** Whether the Edit controls show: the server answered a token, and the page is not the Demo snapshot. */
	editable?: boolean
}

/** One plan's milestones: the net-worth chart with a mark for each reached one, the timeline, and the unreached list. */
let { run, argv, terms, onTerms, plan = null, editable = false }: Props = $props()
const view = $derived(milestoneView(run))
/** The drawer: null when it is shut, else the id it edits (null adds a new Milestone) or deletes. */
let drawing = $state<{ id: string | null; deleting: boolean } | null>(null)

/** Opens the drawer on one Milestone. A refusal from an earlier write is forgotten, so it never shows on the next. */
function open(id: string | null, deleting = false): void {
	editSession.clear()
	drawing = { id, deleting }
}
</script>

<div class="space-y-8">
	{#if plan !== null}<MilestoneAdd {editable} onAdd={() => open(null)} />{/if}
	{#if view === null}
		<EmptyState title="This plan declares no milestones">
			<p>A plan says when it reaches a target by declaring milestones in the plan itself.</p>
		</EmptyState>
	{:else}
		<NetWorthChart {run} {terms} {onTerms} listedElsewhere />
		<MilestoneTimeline
			reached={view.reached}
			{plan}
			{editable}
			onEdit={(id) => open(id)}
			onDelete={(id) => open(id, true)}
		/>
		<UnreachedList
			unreached={view.unreached}
			{plan}
			{editable}
			onEdit={(id) => open(id)}
			onDelete={(id) => open(id, true)}
		/>
	{/if}
	<Provenance name="Milestones" commands={[argv]} />
</div>
{#if plan !== null && editable}
	<MilestoneDrawer
		open={drawing !== null}
		{plan}
		id={drawing?.id ?? null}
		deleting={drawing?.deleting ?? false}
		onClose={() => (drawing = null)}
	/>
{/if}
