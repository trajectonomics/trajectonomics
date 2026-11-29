<script lang="ts">
import { formatDate } from "../../lib/format"
import type { ReachedMilestone } from "../../lib/view/milestones/milestones"
import type { MilestonePlan } from "../../lib/view/milestones/plan"
import EmptyState from "../ui/EmptyState.svelte"
import ItemName from "../ui/ItemName.svelte"
import StateIcon from "../ui/StateIcon.svelte"
import MilestoneCardActions from "./MilestoneCardActions.svelte"

interface Props {
	/** The Milestones the plan reached, in date order. */
	reached: readonly ReachedMilestone[]
	/** The plan the controls write, or null when the page has no document to write. */
	plan?: MilestonePlan | null
	/** Whether the Edit controls show: the server answered a token, and the page is not the Demo snapshot. */
	editable?: boolean
	/** Opens the drawer on the Milestone of that id. */
	onEdit?: (id: string) => void
	/** Opens the drawer on that Milestone's delete. */
	onDelete?: (id: string) => void
}

let {
	reached,
	plan = null,
	editable = false,
	onEdit = () => {},
	onDelete = () => {},
}: Props = $props()
</script>

<section aria-labelledby="milestones-reached" class="space-y-3">
	<h2 id="milestones-reached" class="text-base font-semibold">Reached</h2>
	{#if reached.length === 0}
		<EmptyState title="No milestone reached" />
	{:else}
		<ol class="ml-2 space-y-5 border-l border-border pl-6">
			{#each reached as milestone (milestone.id)}
				<li id={milestone.id} class="relative">
					<span
						aria-hidden="true"
						class="absolute top-1.5 -left-[31px] size-3 rounded-full border-2 border-accent bg-background"
					></span>
					<p class="flex items-center gap-1.5 text-sm text-muted-foreground">
						<StateIcon state={milestone.state} />
						<time class="text-success" datetime={milestone.date}>{formatDate(milestone.date)}</time>
					</p>
					<p class="font-medium"><ItemName kind="milestone" id={milestone.id} /></p>
					{#if plan !== null}
						<MilestoneCardActions
							id={milestone.id}
							{plan}
							{editable}
							onEdit={() => onEdit(milestone.id)}
							onDelete={() => onDelete(milestone.id)}
						/>
					{/if}
				</li>
			{/each}
		</ol>
	{/if}
</section>
