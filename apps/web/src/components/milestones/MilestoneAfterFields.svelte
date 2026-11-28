<script lang="ts">
import type { CriterionDraft } from "../../lib/view/milestones/draft"
import { blankChoice, DIRECTION_CHOICES } from "../../lib/view/milestones/options"
import type { Choice } from "../../lib/view/plan-items/options"
import type { Shown } from "../../lib/view/plan-items/problems"
import Field from "../plan-items/Field.svelte"

interface Props {
	criterion: CriterionDraft
	prefix: string
	/** The plan's other Milestones, by the words a Read states for them. */
	milestones: readonly Choice[]
	shown: Shown
}

/** "Some months after another milestone": which one, after or before it, and whole months. */
let { criterion = $bindable(), prefix, milestones, shown }: Props = $props()
const choices = $derived([blankChoice("Choose another milestone"), ...milestones])
</script>

<Field
	id="{prefix}-milestone"
	label="Other milestone"
	options={choices}
	bind:value={criterion.milestone}
	problem={shown.at(`${prefix}.milestone`)}
/>
<Field
	id="{prefix}-direction"
	label="Does it happen"
	options={DIRECTION_CHOICES}
	bind:value={criterion.direction}
	problem={shown.at(`${prefix}.direction`)}
/>
<Field
	id="{prefix}-months"
	label="Months"
	inputmode="numeric"
	hint="Whole calendar months."
	bind:value={criterion.months}
	problem={shown.at(`${prefix}.months`)}
/>
