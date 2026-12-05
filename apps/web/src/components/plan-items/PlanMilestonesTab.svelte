<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import type { ScenarioShow } from "../../lib/contract"
import { milestonePlanOf } from "../../lib/view/milestones/plan"
import type { MilestoneCardView } from "../../lib/view/plan-items/milestone-cards"
import type { MilestoneMarks } from "../../lib/view/what-if/milestone-marks"
import MilestoneAdd from "../milestones/MilestoneAdd.svelte"
import MilestoneDrawer from "../milestones/MilestoneDrawer.svelte"
import EmptyState from "../ui/EmptyState.svelte"
import PlanMilestoneCards from "./PlanMilestoneCards.svelte"

interface Props {
	/** The plan's Scenario name, its `scenario show` Read and the Snapshot's As-of: what the forms write with. */
	name: string | null
	show: ScenarioShow | null
	asOf: string
	/** The plan's Milestones, each with its date or the year it is not reached by. */
	cards: readonly MilestoneCardView[]
	/** What the What-if session changes in each card, by Milestone id. */
	marks?: MilestoneMarks
	/** Whether the Edit controls show: the server answered a token, and the page is not the Demo snapshot. */
	editable: boolean
}

/** The Plan's Milestones tab: the compact cards, the New control, and the one drawer both open. */
let { name, show, asOf, cards, marks = {}, editable }: Props = $props()
const plan = $derived(name === null || show === null ? null : milestonePlanOf(name, show, asOf))
/** The drawer: null when it is shut, else the id it edits (null adds a new Milestone) or deletes. */
let drawing = $state<{ id: string | null; deleting: boolean } | null>(null)

/** Opens the drawer on one Milestone. A refusal from an earlier write is forgotten, so it never shows on the next. */
function open(id: string | null, deleting = false): void {
	editSession.clear()
	drawing = { id, deleting }
}
</script>

<div class="space-y-4">
	{#if plan !== null}<MilestoneAdd {editable} onAdd={() => open(null)} />{/if}
	{#if cards.length === 0}
		<EmptyState title="No milestones in this plan" />
	{:else}
		<PlanMilestoneCards
			{cards}
			{marks}
			{plan}
			{editable}
			onEdit={(id) => open(id)}
			onDelete={(id) => open(id, true)}
		/>
	{/if}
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
