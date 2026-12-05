<script lang="ts">
import { untrack } from "svelte"
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import { taxProblems } from "../../lib/view/start/tax-save-rules"
import type { TaxModel } from "../../lib/view/start/tax-types"
import { START_WORDS as W } from "../../lib/view/start/words"
import { HINT } from "../guided/styles"
import FormRefusal from "./FormRefusal.svelte"
import TaxNext from "./TaxNext.svelte"
import TaxQuestions from "./TaxQuestions.svelte"
import TaxStepBody from "./TaxStepBody.svelte"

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
	showSkip: boolean
	onMarried: (married: boolean) => void
	onFiling: (filing: "separate" | "joint") => void
	onKind: (person: string, flow: string, kind: string) => void
	onClaim: (person: string, key: string, value: string) => void
	onNext: () => Promise<void>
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
	onNext,
}: Props = $props()

/** The people a disclosure field id names. */
function peopleAt(id: string): readonly string[] {
	return model.returns
		.filter((ret) => id.startsWith(`tax-extra-${ret.person}-`))
		.map((ret) => ret.person)
}

/** Each disclosure's open state, by person: a refusal that names one opens it. */
let open = $state<Record<string, boolean>>(
	untrack(() =>
		Object.fromEntries(
			(refusalAt === null ? [] : peopleAt(refusalAt)).map((person) => [person, true]),
		),
	),
)

/** Opens the disclosures a field id names. */
function openAt(id: string | null): void {
	if (id === null) return
	for (const person of peopleAt(id)) open[person] = true
}

/** Next opens every disclosure a local problem sits in, and the one a refusal names after the save. */
async function submit(event: SubmitEvent): Promise<void> {
	event.preventDefault()
	for (const id of taxProblems(model).keys()) openAt(id)
	await onNext()
	openAt(refusalAt)
}
</script>

<form class="space-y-6" onsubmit={submit}>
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
		<TaxStepBody
			{model}
			{editable}
			{problems}
			{refusal}
			{refusalAt}
			{open}
			onOpen={(person, value) => (open[person] = value)}
			{onKind}
			{onClaim}
		/>
		<p class={HINT}>{W.taxFootnoteFunds}</p>
		<p class={HINT}>{W.taxFootnoteEarlier}</p>
		{#if refusalAbove !== null}<FormRefusal refusal={refusalAbove} />{/if}
		<p class="text-xs text-muted-foreground">{W.nextSaves}</p>
		<TaxNext {editable} {busy} skipHref={showSkip ? "/start/stop/" : null} />
	{/if}
</form>
