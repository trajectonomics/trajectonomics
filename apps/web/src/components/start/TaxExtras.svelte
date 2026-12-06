<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { TaxReturnView } from "../../lib/view/start/tax-types"
import { TAX_WORDS, taxExtrasStored, taxExtrasTitle } from "../../lib/view/start/tax-words"
import { HINT, INPUT, LABEL } from "../guided/styles"
import FieldProblem from "./FieldProblem.svelte"

interface Props {
	ret: TaxReturnView
	editable: boolean
	problems: ReadonlyMap<string, string>
	refusal: SetupRefusal | null
	/** The disclosure field the refusal names, when it names one. */
	refusalAt: string | null
	/** Whether this return's disclosure is open; Step Tax opens it on a problem inside it, and only the person closes it. */
	open: boolean
	onOpen: (open: boolean) => void
	onClaim: (person: string, key: string, value: string) => void
}

let { ret, editable, problems, refusal, refusalAt, open, onOpen, onClaim }: Props = $props()
const FIELDS = [
	{ key: "lifeInsurance", slug: "life", label: TAX_WORDS.taxLifeInsurance },
	{ key: "healthInsurance", slug: "health", label: TAX_WORDS.taxHealthInsurance },
	{
		key: "parentHealthInsurance",
		slug: "parent-health",
		label: TAX_WORDS.taxParentHealthInsurance,
	},
	{ key: "mortgageInterest", slug: "mortgage", label: TAX_WORDS.taxMortgageInterest },
]
const fields = $derived(
	FIELDS.map((field) => ({ ...field, id: `tax-extra-${ret.person}-${field.slug}` })),
)
</script>

<details {open} ontoggle={(event) => onOpen(event.currentTarget.open)} class="rounded-md border border-border p-3">
	<summary
		class="cursor-pointer text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
		>{taxExtrasTitle(ret.name, ret.joint)}</summary
	>
	<div class="mt-3 space-y-3">
		{#if ret.extrasOnlyStored}
			<p class={HINT}>{taxExtrasStored(ret.name, ret.joint)}</p>
		{/if}
		{#each fields as field (field.key)}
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
						oninput={(event) => onClaim(ret.person, field.key, event.currentTarget.value)}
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
