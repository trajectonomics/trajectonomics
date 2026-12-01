<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { TaxModel } from "../../lib/view/start/tax-types"
import { START_WORDS as W } from "../../lib/view/start/words"
import { HINT } from "../guided/styles"
import FormRefusal from "./FormRefusal.svelte"
import TaxExtras from "./TaxExtras.svelte"
import TaxNext from "./TaxNext.svelte"
import TaxQuestions from "./TaxQuestions.svelte"
import TaxReturnCard from "./TaxReturnCard.svelte"

interface Props {
	model: TaxModel
	editable: boolean
	busy: boolean
	problems: ReadonlyMap<string, string>
	refusal: SetupRefusal | null
	/** The field id the last refusal names, or null when it sits above Next. */
	refusalAt: string | null
	/** A refusal no card field names, shown above the primary. */
	refusalAbove: SetupRefusal | null
	/** Whether Skip shows: only while the plan stores no tax. */
	showSkip: boolean
	onMarried: (married: boolean) => void
	onFiling: (filing: "separate" | "joint") => void
	onKind: (flow: string, kind: string) => void
	onClaim: (person: string, key: string, value: string) => void
	onExtra: (key: string, value: string) => void
	onNext: () => void
}

let {
	model,
	editable,
	busy,
	problems,
	refusal,
	refusalAt,
	refusalAbove,
	showSkip,
	onMarried,
	onFiling,
	onKind,
	onClaim,
	onExtra,
	onNext,
}: Props = $props()
const extras = $derived(model.returns.find((ret) => ret.extras) ?? null)
const extrasOpen = $derived(
	[...problems.keys()].some((id) => id.startsWith("tax-extra-")) ||
		(refusalAt?.startsWith("tax-extra-") ?? false),
)
</script>

<form
	class="space-y-6"
	onsubmit={(event) => {
		event.preventDefault()
		onNext()
	}}
>
	{#if !model.hasIncome}
		<p class="text-sm">{W.taxNoIncome}</p>
		<TaxNext {editable} {busy} skipHref={null} />
	{:else}
		<TaxQuestions
			{model}
			{editable}
			refusal={refusalAt === "tax-filing" ? refusal : null}
			{onMarried}
			{onFiling}
		/>
		{#each model.returns as ret (ret.person)}
			<TaxReturnCard
				{ret}
				{editable}
				{problems}
				{refusal}
				{refusalAt}
				{onKind}
				{onClaim}
			/>
		{/each}
		{#if extras !== null}
			<TaxExtras
				ret={extras}
				{editable}
				{problems}
				{refusal}
				{refusalAt}
				open={extrasOpen}
				{onExtra}
			/>
		{/if}
		<p class={HINT}>{W.taxFootnoteFunds}</p>
		<p class={HINT}>{W.taxFootnoteEarlier}</p>
		{#if refusalAbove !== null}<FormRefusal refusal={refusalAbove} />{/if}
		<p class="text-xs text-muted-foreground">{W.nextSaves}</p>
		<TaxNext {editable} {busy} skipHref={showSkip ? "/start/stop/" : null} />
	{/if}
</form>
