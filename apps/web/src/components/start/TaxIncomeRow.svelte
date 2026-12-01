<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { TaxIncomeView } from "../../lib/view/start/tax-types"
import { TAX_KIND_NAMES, TAX_KINDS, TAX_WORDS } from "../../lib/view/start/tax-words"
import { incomeEcho } from "../../lib/view/start/work-words"
import { BUTTON, HINT } from "../guided/styles"
import FieldProblem from "./FieldProblem.svelte"

interface Props {
	/** The income row: its label, amount, frequency and kind. */
	income: TaxIncomeView
	editable: boolean
	/** The local message this row broke, such as a kind nobody chose. */
	problem: string | null
	/** The CLI's refusal, when its path names this Flow. */
	refusal: SetupRefusal | null
	onKind: (kind: string) => void
}

let { income, editable, problem, refusal, onKind }: Props = $props()
const id = $derived(`tax-kind-${income.flow}`)
const name = $derived(income.kind === null ? null : (TAX_KIND_NAMES[income.kind] ?? income.kind))
</script>

<div class="space-y-2">
	<p class="text-sm">
		{incomeEcho(income.label, income.amount, income.frequency)} · {TAX_WORDS.taxTaxedAs}
		<strong>{name ?? TAX_WORDS.taxChoose}</strong>
	</p>
	<details open={income.kind === null} class="space-y-1">
		<summary id="tax-change-{income.flow}" class="cursor-pointer text-sm underline underline-offset-4"
			>{TAX_WORDS.taxChange}</summary
		>
		<div class="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="{income.label} tax kind">
			{#each TAX_KINDS as choice (choice.value)}
				<button
					type="button"
					disabled={!editable}
					aria-pressed={income.kind === choice.value}
					class="{BUTTON} {income.kind === choice.value ? 'border-primary font-medium text-primary' : ''}"
					onclick={() => onKind(choice.value)}>{choice.label}</button
				>
			{/each}
		</div>
	</details>
	{#if income.kind === "income.section40_8.general"}<p class={HINT}>{TAX_WORDS.taxNote408}</p>{/if}
	<FieldProblem id="{id}-problem" {problem} {refusal} />
</div>
