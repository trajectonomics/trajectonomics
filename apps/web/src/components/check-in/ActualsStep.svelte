<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import { actualsSession } from "../../client/record-actuals.svelte.js"
import type { Snapshot } from "../../lib/contract"
import { actualsSheet } from "../../lib/view/check-in/actuals"
import { previewView } from "../../lib/view/check-in/actuals-preview"
import ReportSection from "../ledger/ReportSection.svelte"
import Drawer from "../ui/Drawer.svelte"
import ActualsForm from "./ActualsForm.svelte"
import ActualsPreview from "./ActualsPreview.svelte"
import ActualsSaved from "./ActualsSaved.svelte"

interface Props {
	snapshot: Snapshot
	/** A hosted visitor reads the month but cannot write to the ledger. */
	canRecord: boolean
}

let { snapshot, canRecord }: Props = $props()
const sheet = $derived(actualsSheet(snapshot))
const previewImport = $derived.by(() => {
	const previewed = actualsSession.previewed
	if (!actualsSession.previewShown || previewed === null || !previewed.answer.ok) return null
	return "imported" in previewed.answer ? previewed.answer.imported : null
})
const previewRows = $derived(
	sheet !== null && previewImport !== null ? previewView(previewImport, sheet) : [],
)
const savedRows = $derived(
	sheet !== null && actualsSession.saved !== null ? previewView(actualsSession.saved, sheet) : [],
)

// Leaving the page closes the drawer, as the values sheet does: an unsaved draft stays, a saved month is forgotten.
$effect(() => () => actualsSession.close())
</script>

<!-- One month's income and spending, posted as one Edit after the person has seen what traj would write. -->
<ReportSection id="check-in-actuals" title="What happened this month" icon="calendar">
	{#if !canRecord}
		<p class="text-sm text-muted-foreground">
			Open your plan in OpenRetire on your own computer to record this month.
		</p>
	{:else if sheet === null || sheet.against.length === 0}
		<p class="text-sm">Add an account to post against first.</p>
	{:else if sheet.income.length === 0 && sheet.spending.length === 0}
		<p class="text-sm">No income or spending categories yet. Add one with openretire account add.</p>
	{:else}
		<div class="flex flex-wrap justify-end gap-2">
			<button
				type="button"
				onclick={() => actualsSession.show()}
				class="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			>
				Record what happened
			</button>
		</div>
		<Drawer
			open={actualsSession.open}
			title="What happened this month"
			onClose={() => actualsSession.close()}
			locked={editSession.busy}
		>
			{#if actualsSession.saved !== null && sheet !== null}
				<ActualsSaved
					month={sheet.month}
					imported={actualsSession.saved}
					rows={savedRows}
					onDone={() => actualsSession.close()}
				/>
			{:else if previewImport !== null}
				<ActualsPreview
					rows={previewRows}
					busy={editSession.busy}
					onSave={() => void actualsSession.save()}
					onBack={() => actualsSession.back()}
				/>
			{:else}
				<ActualsForm {sheet} />
			{/if}
		</Drawer>
	{/if}
</ReportSection>
