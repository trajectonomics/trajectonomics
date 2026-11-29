<script lang="ts">
import type { CriterionDraft } from "../../lib/view/milestones/draft"
import type { Shown } from "../../lib/view/plan-items/problems"
import Field from "../plan-items/Field.svelte"

interface Props {
	criterion: CriterionDraft
	/** The condition's key in the form, as `criteria.<index>`. */
	prefix: string
	shown: Shown
}

/** "On a date": the one date the condition holds from. Nothing is filled in. */
let { criterion = $bindable(), prefix, shown }: Props = $props()
</script>

<Field
	id="{prefix}-date"
	label="Date"
	hint="YYYY-MM-DD"
	bind:value={criterion.date}
	problem={shown.at(`${prefix}.date`)}
/>
