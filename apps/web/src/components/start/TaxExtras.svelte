<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { TaxReturnView } from "../../lib/view/start/tax-types"
import { TAX_WORDS, taxExtrasTitle } from "../../lib/view/start/tax-words"
import { HINT, INPUT, LABEL } from "../guided/styles"
import FieldProblem from "./FieldProblem.svelte"

interface Props {
	ret: TaxReturnView
	editable: boolean
	problems: ReadonlyMap<string, string>
	refusal: SetupRefusal | null
	/** The disclosure field the refusal names, when it names one. */
	refusalAt: string | null
	/** Whether the disclosure is open; Step Tax opens it on a disclosure problem, and only the person closes it. */
	open?: boolean
	onExtra: (key: string, value: string) => void
}

let {
	ret,
	editable,
	problems,
	refusal,
	refusalAt,
	open = $bindable(false),
	onExtra,
}: Props = $props()
const FIELDS = [
	{ key: "lifeInsurance", id: "tax-extra-life", label: TAX_WORDS.taxLifeInsurance },
	{ key: "healthInsurance", id: "tax-extra-health", label: TAX_WORDS.taxHealthInsurance },
	{
		key: "parentHealthInsurance",
		id: "tax-extra-parent-health",
		label: TAX_WORDS.taxParentHealthInsurance,
	},
	{ key: "mortgageInterest", id: "tax-extra-mortgage", label: TAX_WORDS.taxMortgageInterest },
]
</script>

<details bind:open class="rounded-md border border-border p-3">
	<summary
		class="cursor-pointer text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
		>{taxExtrasTitle(ret.name, ret.joint)}</summary
	>
	<div class="mt-3 space-y-3">
		{#each FIELDS as field (field.key)}
			{#if field.key !== "parentHealthInsurance" || ret.showParentHealth}
				<div class="space-y-1.5">
					<label for={field.id} class={LABEL}>{field.label}</label>
					<input
						id={field.id}
						class={INPUT}
						inputmode="decimal"
						autocomplete="off"
						disabled={!editable}
						value={ret.claims[field.key] ?? ""}
						oninput={(event) => onExtra(field.key, event.currentTarget.value)}
					/>
					{#if field.key === "parentHealthInsurance" && ret.parentHealthOnlyStored}
						<p class={HINT}>{TAX_WORDS.taxNoParentHealthStored}</p>
					{/if}
					<FieldProblem
						id="{field.id}-problem"
						problem={problems.get(field.id) ?? null}
						refusal={refusalAt === field.id ? refusal : null}
					/>
				</div>
			{/if}
		{/each}
	</div>
</details>
