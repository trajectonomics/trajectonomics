<script lang="ts">
import type { CriterionDraft } from "../../lib/view/milestones/draft"
import type { Choice } from "../../lib/view/plan-items/options"
import type { Shown } from "../../lib/view/plan-items/problems"
import MilestoneConditionFields from "./MilestoneConditionFields.svelte"

interface Props {
	criterion: CriterionDraft
	index: number
	/** The five kinds, each with its blank first choice. */
	kinds: readonly Choice[]
	/** Whether the household has a person, so "At an age" can be chosen. */
	hasPeople: boolean
	people: readonly Choice[]
	milestones: readonly Choice[]
	accounts: readonly Choice[]
	shown: Shown
	onRemove: () => void
}

/** One condition: its kind in plain words, then the fields that kind takes, and a control that takes it out. */
let {
	criterion = $bindable(),
	index,
	kinds,
	hasPeople,
	people,
	milestones,
	accounts,
	shown,
	onRemove,
}: Props = $props()
const prefix = $derived(`criteria.${index}`)
const problem = $derived(shown.at(`${prefix}.kind`))
const button =
	"rounded-md border border-border bg-card px-2 py-1 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
</script>

<fieldset class="space-y-3 rounded-lg border border-border p-3">
	<legend class="px-1 text-sm font-medium">Condition {index + 1}</legend>
	<div class="space-y-1.5">
		<label for="{prefix}-kind" class="block text-sm font-medium text-foreground">What it waits for</label>
		<select
			id="{prefix}-kind"
			bind:value={criterion.kind}
			aria-invalid={problem ? "true" : undefined}
			aria-describedby={problem ? `${prefix}-kind-problem` : undefined}
			class="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
		>
			{#each kinds as kind (kind.value)}
				<option value={kind.value} disabled={!hasPeople && kind.value === "age"}>{kind.label}</option>
			{/each}
		</select>
		{#if problem}<p id="{prefix}-kind-problem" role="alert" class="text-sm text-destructive">{problem}</p>{/if}
		{#if !hasPeople}
			<p class="text-xs text-muted-foreground">
				At an age needs a person in the household.
				<a class="underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" href="/household/">Add a person</a>
			</p>
		{/if}
	</div>
	<MilestoneConditionFields {criterion} {prefix} {people} {milestones} {accounts} {shown} />
	<button type="button" class={button} aria-label="Remove condition {index + 1}" onclick={onRemove}>Remove</button>
</fieldset>
