<script lang="ts">
import type { MilestoneDraft } from "../../lib/view/milestones/draft"
import { emptyCriterion } from "../../lib/view/milestones/draft"
import type { Choice } from "../../lib/view/plan-items/options"
import type { Shown } from "../../lib/view/plan-items/problems"
import MilestoneConditionEditor from "./MilestoneConditionEditor.svelte"

interface Props {
	draft: MilestoneDraft
	kinds: readonly Choice[]
	hasPeople: boolean
	people: readonly Choice[]
	milestones: readonly Choice[]
	accounts: readonly Choice[]
	shown: Shown
	/** Called when a condition is added or removed: what the form said about a place no longer holds. */
	onShape: () => void
}

/** The conditions, one or more, each with its fields and an "Add" at the end. */
let {
	draft = $bindable(),
	kinds,
	hasPeople,
	people,
	milestones,
	accounts,
	shown,
	onShape,
}: Props = $props()
const button =
	"rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
</script>

<section aria-label="Conditions" class="space-y-3">
	<h3 class="text-sm font-semibold">Conditions</h3>
	<p class="text-xs text-muted-foreground">Every condition is your own: nothing is filled in for you.</p>
	{#each draft.criteria as criterion, index (index)}
		<MilestoneConditionEditor
			bind:criterion={() => criterion, (value) => (draft.criteria[index] = value)}
			{index}
			{kinds}
			{hasPeople}
			{people}
			{milestones}
			{accounts}
			{shown}
			onRemove={() => {
				draft.criteria.splice(index, 1)
				onShape()
			}}
		/>
	{/each}
	{#if shown.at("criteria")}<p role="alert" class="text-sm text-destructive">{shown.at("criteria")}</p>{/if}
	<button type="button" class={button} onclick={() => {
		draft.criteria.push(emptyCriterion())
		onShape()
	}}>Add a condition</button>
</section>
