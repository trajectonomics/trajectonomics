<script lang="ts">
import type { AddKind } from "../../client/start-work-actions"
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import { START_STEP_WORDS } from "../../lib/view/start/steps"
import { START_WORDS as W } from "../../lib/view/start/words"
import type { IncomeDraft, PotDraft, Work } from "../../lib/view/start/work"
import { drawnRows, refusalOnForm } from "../../lib/view/start/work-refusal"
import type { IncomeChange } from "../../lib/view/start/work-rows"
import type { SetupPerson } from "../../lib/view/start/you"
import { HINT, PRIMARY } from "../guided/styles"
import FormRefusal from "./FormRefusal.svelte"
import PotQuestion from "./PotQuestion.svelte"
import WorkBlocks from "./WorkBlocks.svelte"

interface Props {
	people: readonly SetupPerson[]
	incomes: readonly IncomeDraft[]
	potMode: "together" | "separate"
	pot: readonly PotDraft[]
	problems: ReadonlyMap<string, string>
	/** What the last Next was refused with, shown above the primary on the right. */
	refusal: SetupRefusal | null
	/** Whether this save would drop the stored tax, which the Tax step then asks again. */
	taxNote: boolean
	editable: boolean
	/** Whether a write is in flight, which disables Next. */
	busy: boolean
	onJob: (id: string, work: Work) => void
	onAdd: (id: string, kind: AddKind) => void
	onIncome: (id: string, change: IncomeChange) => void
	onRemoveIncome: (id: string) => void
	onPotMode: (mode: "together" | "separate") => void
	onPot: (person: string, amount: string) => void
	onNext: () => void
}

let {
	people,
	incomes,
	potMode,
	pot,
	problems,
	refusal,
	taxNote,
	editable,
	busy,
	onJob,
	onAdd,
	onIncome,
	onRemoveIncome,
	onPotMode,
	onPot,
	onNext,
}: Props = $props()
const hasPartner = $derived(people.some((person) => person.role === "partner"))
const drawn = $derived(drawnRows(incomes, hasPartner && potMode === "separate" ? pot : null))
</script>

<form
	class="space-y-6"
	onsubmit={(event) => {
		event.preventDefault()
		onNext()
	}}
>
	<WorkBlocks
		{people}
		{incomes}
		{problems}
		{refusal}
		{editable}
		{onJob}
		{onAdd}
		{onIncome}
		onRemove={onRemoveIncome}
	/>
	{#if hasPartner}
		<PotQuestion
			{people}
			mode={potMode}
			{pot}
			{problems}
			{refusal}
			{editable}
			onMode={onPotMode}
			onAmount={onPot}
		/>
	{/if}
	{#if taxNote}<p class={HINT}>{W.taxWillAsk}</p>{/if}
	{#if refusal !== null && refusalOnForm(refusal, drawn)}
		<FormRefusal {refusal} />
	{/if}
	<p class="text-xs text-muted-foreground">{W.nextSaves}</p>
	{#if editable}
		<button type="submit" class={PRIMARY} disabled={busy}>
			{busy ? W.saving : START_STEP_WORDS.work.nextLabel}
		</button>
	{/if}
</form>
