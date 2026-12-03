<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import { currentItemText } from "../../client/item-names.svelte.js"
import { entryId } from "../../lib/view/milestones/document"
import type { MilestonePlan } from "../../lib/view/milestones/plan"
import { editable as canEditEntry } from "../../lib/view/milestones/read"

interface Props {
	id: string
	/** The plan the Milestone belongs to, with the document and hashes its Edits name. */
	plan: MilestonePlan
	/** Whether the Edit controls show: the server answered a token, and the page is not the Demo snapshot. */
	editable: boolean
	onEdit: () => void
	/** Opens the drawer on the delete of this Milestone, which asks first or lists what names it. */
	onDelete: () => void
}

/** A card's Edit and Delete, outside its link. The drawer's delete asks before anything is sent. */
let { id, plan, editable, onEdit, onDelete }: Props = $props()
const entry = $derived((plan.doc.milestones ?? []).find((one) => entryId(one) === id) ?? null)
/** Whether the plan's document holds the Milestone: a run row the document lost (it moved on) gets no control. */
const held = $derived(entry !== null)
const shown = $derived(canEditEntry(entry, plan.doc, plan.household))
const called = $derived(currentItemText("milestone", id))
const button =
	"rounded-md border border-border bg-card px-2 py-1 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"

/** Opens the drawer on Delete. A refusal from an earlier write is forgotten, so it never shows on this one. */
function ask(): void {
	editSession.clear()
	onDelete()
}
</script>

{#if editable && held}
	<div class="mt-2 flex flex-wrap gap-2">
		{#if shown}
			<button type="button" class={button} onclick={onEdit}>Edit {called}</button>
		{/if}
		<button type="button" class={button} onclick={ask} disabled={editSession.busy}>Delete {called}</button>
		{#if !shown}
			<p class="basis-full text-xs text-muted-foreground">
				This milestone cannot be shown in the form. Change it with <code>openretire scenario apply</code>.
			</p>
		{/if}
	</div>
{/if}
