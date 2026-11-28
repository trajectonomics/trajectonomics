<script lang="ts">
import type { CriterionDraft } from "../../lib/view/milestones/draft"
import { blankChoice } from "../../lib/view/milestones/options"
import type { Choice } from "../../lib/view/plan-items/options"
import type { Shown } from "../../lib/view/plan-items/problems"
import Field from "../plan-items/Field.svelte"

interface Props {
	criterion: CriterionDraft
	prefix: string
	/** The household's people, by the words a Read states for them. */
	people: readonly Choice[]
	shown: Shown
}

/** "At an age": whose age, and the age in whole years. The date is the household anchor's, never the page's. */
let { criterion = $bindable(), prefix, people, shown }: Props = $props()
const choices = $derived([blankChoice("Choose whose age it is"), ...people])
</script>

<Field
	id="{prefix}-person"
	label="Whose age"
	options={choices}
	bind:value={criterion.person}
	problem={shown.at(`${prefix}.person`)}
/>
<Field
	id="{prefix}-age"
	label="Age"
	inputmode="numeric"
	hint="In whole years. The date is the last day of that person's birth month in that year."
	bind:value={criterion.age}
	problem={shown.at(`${prefix}.age`)}
/>
