<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import { LIFE_PATH, START_STEP_WORDS } from "../../lib/view/start/steps"
import type { StopModel } from "../../lib/view/start/stop-model"
import { STOP_WORDS } from "../../lib/view/start/stop-words"
import { START_WORDS as W } from "../../lib/view/start/words"
import { ageOfSelect } from "../../lib/view/start/you"
import { HINT, INPUT, LABEL, PRIMARY } from "../guided/styles"
import SiteLink from "../ui/SiteLink.svelte"
import FieldProblem from "./FieldProblem.svelte"
import FormRefusal from "./FormRefusal.svelte"

interface Props {
	model: StopModel
	editable: boolean
	/** What a local rule found wrong with the age, or null. */
	problem: string | null
	busy: boolean
	/** The CLI's refusal of the stop row, under the select. */
	refusal: SetupRefusal | null
	/** A refusal no row of this form names, above Next. */
	refusalAbove: SetupRefusal | null
	onChoose: (age: number) => void
	onNext: () => Promise<void>
}

let { model, editable, problem, busy, refusal, refusalAbove, onChoose, onNext }: Props = $props()

/** Next sends the age through the form's own submit, as step Tax does. */
async function submit(event: SubmitEvent): Promise<void> {
	event.preventDefault()
	await onNext()
}
</script>

<form class="space-y-6" onsubmit={submit}>
	{#if model.noChoice}
		<p class="text-sm">{STOP_WORDS.noChoiceLine}</p>
		<SiteLink
			href="/start/you/"
			class="text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			>{STOP_WORDS.changeOnYou}</SiteLink
		>
	{:else}
		<div class="space-y-1.5">
			<label for="stop-age" class={LABEL}>{model.label}</label>
			<select
				id="stop-age"
				class={INPUT}
				disabled={!editable}
				value={model.selected ?? ""}
				aria-describedby={problem === null ? undefined : "stop-age-problem"}
				onchange={(event) => onChoose(ageOfSelect(event.currentTarget.value))}
			>
				{#each model.choices as choice (choice.age)}
					<option value={choice.age}>{choice.label}</option>
				{/each}
			</select>
			{#if refusal !== null}
				<FormRefusal refusal={refusal} />
			{:else}
				<FieldProblem id="stop-age-problem" {problem} refusal={null} />
			{/if}
		</div>
		{#if model.hint !== null}<p class={HINT}>{model.hint}</p>{/if}
		{#if model.early !== null}<p class="text-sm">{model.early}</p>{/if}
		{#if model.couple !== null}<p class={HINT}>{model.couple}</p>{/if}
		{#if refusalAbove !== null}<FormRefusal refusal={refusalAbove} />{/if}
		<p class="text-xs text-muted-foreground">{W.nextSaves}</p>
		{#if editable}
			<button type="submit" class={PRIMARY} disabled={busy}
				>{busy ? W.saving : START_STEP_WORDS.stop.nextLabel}</button
			>
		{:else}
			<SiteLink href={LIFE_PATH} class="{PRIMARY} inline-block"
				>{START_STEP_WORDS.stop.nextLabel}</SiteLink
			>
		{/if}
	{/if}
</form>
