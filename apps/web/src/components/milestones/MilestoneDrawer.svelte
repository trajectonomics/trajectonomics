<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import { currentItemText } from "../../client/item-names.svelte.js"
import type { MilestonePlan } from "../../lib/view/milestones/plan"
import { parsedOf } from "../../lib/view/milestones/read"
import Drawer from "../ui/Drawer.svelte"
import StaleNotice from "../ui/StaleNotice.svelte"
import MilestoneDelete from "./MilestoneDelete.svelte"
import MilestoneForm from "./MilestoneForm.svelte"

interface Props {
	open: boolean
	/** The plan the Milestone belongs to, with the document and hashes its Edits name. */
	plan: MilestonePlan
	/** The id of the Milestone the drawer edits or deletes, or null for a new one. */
	id: string | null
	/** Whether the drawer deletes the Milestone rather than adding or editing one. */
	deleting?: boolean
	onClose: () => void
}

/** The Milestone drawer: one form that adds or edits a Milestone, or asks before deleting one, as web ADR 0035 decides. */
let { open, plan, id, deleting = false, onClose }: Props = $props()
const entry = $derived((plan.doc.milestones ?? []).find((one) => parsedOf(one)?.id === id) ?? null)
const title = $derived(
	deleting && id !== null
		? `Delete ${currentItemText("milestone", id)}`
		: id === null
			? "Add a milestone"
			: `Edit ${currentItemText("milestone", id)}`,
)
</script>

<!-- The form lives only while the drawer is open, so "New milestone" opened again starts from an empty draft. -->
<!-- Locked while a save runs, so closing cannot unmount the form before it shows what the save came to. -->
<Drawer {open} {title} {onClose} locked={editSession.busy}>
	{#if open}
		{#if deleting && id !== null}
			<MilestoneDelete {id} {plan} onDone={onClose} />
		{:else}
			{#if editSession.source === "milestone"}<StaleNotice />{/if}
			<!-- A fresh form for each Milestone: the fields hold the entry the drawer opened on, never one it showed before. -->
			{#key id ?? "new"}
				<MilestoneForm {plan} {entry} onDone={onClose} />
			{/key}
		{/if}
	{/if}
</Drawer>
