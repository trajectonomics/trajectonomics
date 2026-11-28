<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import { currentItemNames, currentItemText } from "../../client/item-names.svelte.js"
import { deleteMilestone } from "../../client/milestone-save.js"
import { actionSource } from "../../lib/view/action-source"
import type { MilestonePlan } from "../../lib/view/milestones/plan"
import { milestoneReferences, referenceWords } from "../../lib/view/milestones/references"
import ActionRefusal from "../ui/ActionRefusal.svelte"

interface Props {
	/** The id of the Milestone the drawer deletes. */
	id: string
	/** The plan the Milestone belongs to, with the document and hash its Edit names. */
	plan: MilestonePlan
	onDone: () => void
}

/** The drawer's delete: the items that name the Milestone, or a confirmation, then one `apply-plan` without it. */
let { id, plan, onDone }: Props = $props()
const names = $derived(currentItemNames())
const called = $derived(currentItemText("milestone", id))
const refused = $derived(milestoneReferences(plan.doc, id))
const source = $derived(actionSource("milestone-delete", id))
const button =
	"rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"

/** Deletes the Milestone as one Edit of the document without it; the drawer closes when the write ran. */
async function remove(): Promise<void> {
	const ran = await deleteMilestone({
		name: plan.name,
		contentHash: plan.contentHash,
		doc: plan.doc,
		id,
		source,
	})
	if (ran) onDone()
}
</script>

{#if refused.length > 0}
	<div class="space-y-3">
		<p class="text-sm text-foreground">Delete {called}? It cannot be deleted while these name it:</p>
		<ul class="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
			{#each refused as reference (reference.kind + reference.id + (reference.edge ?? ""))}
				<li>{referenceWords(reference, names)}</li>
			{/each}
		</ul>
		<p class="text-sm text-muted-foreground">Change those first, then delete it.</p>
		<button type="button" class={button} onclick={onDone}>Keep {called}</button>
	</div>
{:else}
	<div class="space-y-3">
		<p class="text-sm text-foreground">Delete {called} from this plan?</p>
		<p class="text-sm text-muted-foreground">
			The milestone is removed from the plan. A household age that pins one of its conditions is dropped.
		</p>
		<div class="flex flex-wrap gap-2">
			<button type="button" class={button} onclick={remove} disabled={editSession.busy}>
				Delete {called}
			</button>
			<button type="button" class={button} onclick={onDone}>Keep {called}</button>
		</div>
	</div>
{/if}
<ActionRefusal {source} />
