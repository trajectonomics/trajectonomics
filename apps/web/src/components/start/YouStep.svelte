<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import { START_STEP_WORDS } from "../../lib/view/start/steps"
import { START_WORDS as W } from "../../lib/view/start/words"
import type { SetupPerson } from "../../lib/view/start/you"
import { HINT, PRIMARY, PROBLEM } from "../guided/styles"
import YouPeople from "./YouPeople.svelte"

interface Props {
	people: readonly SetupPerson[]
	/** The As-of's year, which the birth-year labels count from. */
	asOf: string
	/** Whether the form may write. */
	editable: boolean
	/** What the last Next was refused with, shown above the primary on the right. */
	refusal: SetupRefusal | null
	/** Whether a write is in flight, which disables Next. */
	busy: boolean
	onName: (id: string, name: string) => void
	onGender: (id: string, gender: "woman" | "man" | undefined) => void
	onBorn: (id: string, year: number, month: string) => void
	onLife: (id: string, age: number) => void
	onRelation: (id: string, relation: "child" | "parent" | "other") => void
	onAddPartner: () => void
	onAddDependent: (relation: "child" | "parent" | "other") => void
	onRemove: (id: string) => void
	onNext: () => void
}

let {
	people,
	asOf,
	editable,
	refusal,
	busy,
	onName,
	onGender,
	onBorn,
	onLife,
	onRelation,
	onAddPartner,
	onAddDependent,
	onRemove,
	onNext,
}: Props = $props()
</script>

<form
	class="space-y-6"
	onsubmit={(event) => {
		event.preventDefault()
		onNext()
	}}
>
	<YouPeople
		{people}
		{asOf}
		{editable}
		problemId={refusal?.row ?? null}
		{onName}
		{onGender}
		{onBorn}
		{onLife}
		{onRelation}
		{onAddPartner}
		{onAddDependent}
		{onRemove}
	/>
	{#if refusal !== null}
		<div id="setup-you-refusal" role="alert" class="space-y-1">
			<p data-cli={refusal.fromCli ? "" : undefined} class={PROBLEM}>{refusal.message}</p>
			{#if refusal.hint !== null}
				<p data-cli={refusal.fromCli ? "" : undefined} class={HINT}>{refusal.hint}</p>
			{/if}
		</div>
	{/if}
	<p class="text-xs text-muted-foreground">{W.nextSaves}</p>
	{#if editable}
		<button type="submit" class={PRIMARY} disabled={busy}>
			{busy ? W.saving : START_STEP_WORDS.you.nextLabel}
		</button>
	{/if}
</form>
