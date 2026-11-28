<script lang="ts">
import type { CriterionDraft } from "../../lib/view/milestones/draft"
import { COMPARISON_CHOICES, TERMS_CHOICES } from "../../lib/view/milestones/options"
import type { Choice } from "../../lib/view/plan-items/options"
import type { Shown } from "../../lib/view/plan-items/problems"
import Field from "../plan-items/Field.svelte"
import MilestoneFigureFields from "./MilestoneFigureFields.svelte"

interface Props {
	criterion: CriterionDraft
	prefix: string
	accounts: readonly Choice[]
	shown: Shown
}

/** "When one figure reaches N times another": the figure, at least or at most, the times, the other figure and the terms. */
let { criterion = $bindable(), prefix, accounts, shown }: Props = $props()
</script>

<MilestoneFigureFields
	id={prefix}
	bind:figure={criterion.figure}
	bind:accounts={criterion.accounts}
	choices={accounts}
	problem={shown.at(`${prefix}.figure`)}
	accountsProblem={shown.at(`${prefix}.accounts`)}
/>
<Field
	id="{prefix}-comparison"
	label="The figure is"
	options={COMPARISON_CHOICES}
	bind:value={criterion.comparison}
	problem={shown.at(`${prefix}.comparison`)}
/>
<Field
	id="{prefix}-times"
	label="Times"
	inputmode="decimal"
	hint="Such as 25 or 1.5, with at most two decimal places."
	bind:value={criterion.times}
	problem={shown.at(`${prefix}.times`)}
/>
<MilestoneFigureFields
	id="{prefix}-base"
	label="Times the other figure"
	bind:figure={criterion.base}
	bind:accounts={criterion.baseAccounts}
	choices={accounts}
	problem={shown.at(`${prefix}.base`)}
	accountsProblem={shown.at(`${prefix}.baseAccounts`)}
/>
<Field
	id="{prefix}-terms"
	label="The money"
	options={TERMS_CHOICES}
	bind:value={criterion.terms}
	problem={shown.at(`${prefix}.terms`)}
/>
