<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import { currentItemText } from "../../client/item-names.svelte.js"
import { submitMilestone } from "../../client/milestone-submit.js"
import type { MilestoneDraft } from "../../lib/view/milestones/draft"
import { milestoneFormOf } from "../../lib/view/milestones/form"
import { COMBINE_CHOICES, CRITERION_KIND_CHOICES } from "../../lib/view/milestones/options"
import type { MilestonePlan } from "../../lib/view/milestones/plan"
import { draftOf } from "../../lib/view/milestones/read"
import { layoutOf, milestoneShown } from "../../lib/view/milestones/refusal"
import type { Problems } from "../../lib/view/plan-items/problems"
import Field from "../plan-items/Field.svelte"
import FormAlert from "../ui/FormAlert.svelte"
import MilestoneConditionList from "./MilestoneConditionList.svelte"

interface Props {
	/** The plan the Milestone belongs to, with the document and hashes its Edits name. */
	plan: MilestonePlan
	/** The stored entry the form edits, or null for a new Milestone. */
	entry: unknown | null
	onDone: () => void
}

let { plan, entry, onDone }: Props = $props()
const initial = () => draftOf(entry, plan.household)
let draft: MilestoneDraft = $state(initial())
let problems: Problems = $state({})
let general = $state<string | null>(null)
let sent = $state.raw(layoutOf(null))
/** The refusal the save stated, kept because a put-back of the plan clears the session's copy. */
let failure = $state.raw(editSession.failure)
let message = $state<string | null>(null)
const choices = $derived(milestoneFormOf(plan, entry, currentItemText))
const shown = $derived(milestoneShown(problems, failure, message, sent))
const button =
	"rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"

/** A refusal and the form's own problems are keyed to a condition's place, which adding or removing one changes. */
function forget(): void {
	editSession.clear()
	problems = {}
	failure = null
	message = null
	sent = layoutOf(null)
}

/** Saves the Milestone as web ADR 0033 decides, then shows what refused it at its field. */
async function save(event: SubmitEvent): Promise<void> {
	event.preventDefault()
	forget()
	general = null
	const outcome = await submitMilestone(plan, entry, draft)
	problems = outcome.problems ?? {}
	sent = outcome.layout
	if (outcome.saved?.done === true) {
		onDone()
		return
	}
	failure = outcome.saved?.failure ?? null
	message = outcome.saved?.message ?? null
	general = outcome.saved?.general ?? null
}
</script>

<form onsubmit={save} class="space-y-6" aria-label="Set the milestone">
	<Field
		id="milestone-name"
		label="Name"
		hint="What you call this milestone. Its id is made from this name."
		bind:value={draft.name}
		problem={shown.at("name")}
	/>
	{#if draft.criteria.length > 1}
		<Field
			id="milestone-combine"
			label="It is reached when"
			options={COMBINE_CHOICES}
			bind:value={draft.combine}
			problem={shown.at("combine")}
		/>
	{/if}
	<MilestoneConditionList
		bind:draft
		kinds={CRITERION_KIND_CHOICES}
		hasPeople={choices.people.length > 0}
		people={choices.people}
		milestones={choices.milestones}
		accounts={choices.accounts}
		{shown}
		onShape={forget}
	/>
	{#if shown.general}<FormAlert message={shown.general} />{/if}
	{#if general !== null}<FormAlert message={general} />{/if}
	<button type="submit" disabled={editSession.busy} class={button}>Save</button>
</form>
