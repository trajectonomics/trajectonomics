<script lang="ts">
import { formatDate } from "../../lib/format"
import type { UnreachedMilestone } from "../../lib/view/milestones/milestones"
import type { MilestonePlan } from "../../lib/view/milestones/plan"
import ItemName from "../ui/ItemName.svelte"
import StateIcon from "../ui/StateIcon.svelte"
import MilestoneCardActions from "./MilestoneCardActions.svelte"

interface Props {
	/** The Milestones the plan did not reach, in Scenario order. */
	unreached: readonly UnreachedMilestone[]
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
	unreached,
	plan = null,
	editable = false,
	onEdit = () => {},
	onDelete = () => {},
}: Props = $props()
</script>

<!-- Listed apart from the timeline, so a missed target is not read as one that is only far off. -->
{#if unreached.length > 0}
	<section aria-labelledby="milestones-unreached" class="space-y-3">
		<h2 id="milestones-unreached" class="text-base font-semibold">Unreached</h2>
		<ul class="space-y-2">
			{#each unreached as milestone (milestone.id)}
				<li id={milestone.id} class="rounded-lg border border-border bg-card p-4">
					<p class="font-medium"><ItemName kind="milestone" id={milestone.id} /></p>
					<p class="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
						<StateIcon state={milestone.state} />
						Not reached by <time datetime={milestone.notReachedBy}>{formatDate(milestone.notReachedBy)}</time>
					</p>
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
		</ul>
	</section>
{/if}
