<script lang="ts">
import { START_STEP_WORDS } from "../../lib/view/start/steps"
import { START_WORDS as W } from "../../lib/view/start/words"
import { HINT, PRIMARY } from "../guided/styles"
import FormRefusal from "./FormRefusal.svelte"
import SpendCategories from "./SpendCategories.svelte"
import SpendDependents from "./SpendDependents.svelte"
import SpendFreeRows from "./SpendFreeRows.svelte"
import type { SpendingStepProps } from "./spending-step-props"

let {
	answers,
	people,
	hasPartner,
	holderName,
	partnerName,
	problems,
	refusal,
	refusalAbove,
	editable,
	busy,
	onCategory,
	onAddFree,
	onFree,
	onRemoveFree,
	onDependent,
	onNext,
}: SpendingStepProps = $props()
</script>

<form
	class="space-y-6"
	onsubmit={(event) => {
		event.preventDefault()
		onNext()
	}}
>
	<p class={HINT}>{W.spendSubtitle}</p>
	<SpendCategories
		categories={answers.categories}
		{hasPartner}
		{holderName}
		{partnerName}
		{problems}
		{refusal}
		{editable}
		{onCategory}
	/>
	<SpendFreeRows
		rows={answers.free}
		{people}
		{hasPartner}
		{holderName}
		{partnerName}
		{problems}
		{refusal}
		{editable}
		{onAddFree}
		{onFree}
		{onRemoveFree}
	/>
	{#if answers.dependents.length > 0}
		<SpendDependents
			rows={answers.dependents}
			{people}
			{hasPartner}
			{holderName}
			{partnerName}
			{problems}
			{refusal}
			{editable}
			{onDependent}
		/>
	{/if}
	{#if refusalAbove !== null}
		<FormRefusal refusal={refusalAbove} />
	{/if}
	<p class="text-xs text-muted-foreground">{W.nextSaves}</p>
	{#if editable}
		<button type="submit" class={PRIMARY} disabled={busy}>
			{busy ? W.saving : START_STEP_WORDS.spending.nextLabel}
		</button>
	{/if}
</form>
