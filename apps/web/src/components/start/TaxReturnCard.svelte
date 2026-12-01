<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { TaxReturnView } from "../../lib/view/start/tax-types"
import TaxClaims from "./TaxClaims.svelte"
import TaxIncomeRow from "./TaxIncomeRow.svelte"

interface Props {
	/** The return this card draws: its name, incomes, claims and disclosure. */
	ret: TaxReturnView
	editable: boolean
	problems: ReadonlyMap<string, string>
	refusal: SetupRefusal | null
	/** The field id the refusal names, when it names one of this card's fields. */
	refusalAt: string | null
	onKind: (person: string, flow: string, kind: string) => void
	onClaim: (person: string, key: string, value: string) => void
}

let { ret, editable, problems, refusal, refusalAt, onKind, onClaim }: Props = $props()
</script>

<section class="space-y-4 rounded-lg border border-border p-4" data-tax-return={ret.person}>
	<h2 class="text-base font-semibold">{ret.name}</h2>
	{#each ret.incomes as income (income.flow)}
		{@const id = `tax-kind-${ret.person}-${income.flow}`}
		<TaxIncomeRow
			person={ret.person}
			{income}
			{editable}
			problem={problems.get(id) ?? null}
			refusal={refusalAt === id ? refusal : null}
			onKind={(kind) => onKind(ret.person, income.flow, kind)}
		/>
	{/each}
	<TaxClaims
		{ret}
		{editable}
		{problems}
		{refusal}
		{refusalAt}
		onClaim={(key, value) => onClaim(ret.person, key, value)}
	/>
</section>
