<script lang="ts">
import type { CriterionDraft } from "../../lib/view/milestones/draft"
import type { Choice } from "../../lib/view/plan-items/options"
import type { Shown } from "../../lib/view/plan-items/problems"
import MilestoneAfterFields from "./MilestoneAfterFields.svelte"
import MilestoneAgeFields from "./MilestoneAgeFields.svelte"
import MilestoneAmountFields from "./MilestoneAmountFields.svelte"
import MilestoneDateFields from "./MilestoneDateFields.svelte"
import MilestoneMultipleFields from "./MilestoneMultipleFields.svelte"

interface Props {
	criterion: CriterionDraft
	prefix: string
	people: readonly Choice[]
	milestones: readonly Choice[]
	accounts: readonly Choice[]
	shown: Shown
}

/** The fields of one condition, by the kind it is set to. Nothing is shown for a kind not chosen yet. */
let { criterion = $bindable(), prefix, people, milestones, accounts, shown }: Props = $props()
</script>

{#if criterion.kind === "date"}
	<MilestoneDateFields {criterion} {prefix} {shown} />
{:else if criterion.kind === "age"}
	<MilestoneAgeFields {criterion} {prefix} {people} {shown} />
{:else if criterion.kind === "after"}
	<MilestoneAfterFields {criterion} {prefix} {milestones} {shown} />
{:else if criterion.kind === "amount"}
	<MilestoneAmountFields {criterion} {prefix} {accounts} {shown} />
{:else if criterion.kind === "multiple"}
	<MilestoneMultipleFields {criterion} {prefix} {accounts} {shown} />
{/if}
