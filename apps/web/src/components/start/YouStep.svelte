<script lang="ts">
import { tick } from "svelte"
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import { START_STEP_WORDS } from "../../lib/view/start/steps"
import { START_WORDS as W } from "../../lib/view/start/words"
import { dependentsOf, holderOf, partnerOf, type SetupPerson } from "../../lib/view/start/you"
import { HINT, PRIMARY, PROBLEM } from "../guided/styles"
import AddPeople from "./AddPeople.svelte"
import PersonCard from "./PersonCard.svelte"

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
const holder = $derived(holderOf(people))
const partner = $derived(partnerOf(people))
const dependents = $derived(dependentsOf(people))
let addSomeone = $state<HTMLButtonElement>()

/** Focuses a person's Name once the form has drawn them. */
async function focusName(id: string): Promise<void> {
	await tick()
	document.getElementById(`you-${id}-name`)?.focus()
}

/** Adds the one partner, then puts the caret in their Name. */
async function addPartner(): Promise<void> {
	onAddPartner()
	await focusName("partner")
}

/** Adds a dependent of the chosen relation, then puts the caret in the new Name. */
async function addDependent(relation: "child" | "parent" | "other"): Promise<void> {
	const before = new Set(people.map((person) => person.id))
	onAddDependent(relation)
	await tick()
	const added = people.find((person) => !before.has(person.id))
	if (added !== undefined) await focusName(added.id)
}

/** Removes a person, then hands focus to the button that can add one back. */
async function remove(id: string): Promise<void> {
	onRemove(id)
	await tick()
	addSomeone?.focus()
}
</script>

{#snippet card(person: SetupPerson)}
	<PersonCard
		{person}
		{asOf}
		{editable}
		problem={refusal?.row === person.id}
		onName={(name) => onName(person.id, name)}
		onGender={(gender) => onGender(person.id, gender)}
		onBorn={(year, month) => onBorn(person.id, year, month)}
		onLife={(age) => onLife(person.id, age)}
		onRelation={(relation) => onRelation(person.id, relation)}
		onRemove={() => void remove(person.id)}
	/>
{/snippet}

<form
	class="space-y-6"
	onsubmit={(event) => {
		event.preventDefault()
		onNext()
	}}
>
	{#if holder !== null}{@render card(holder)}{/if}
	{#if partner !== null}{@render card(partner)}{/if}
	{#each dependents as person (person.id)}{@render card(person)}{/each}
	{#if editable}
		<AddPeople
			hasPartner={partner !== null}
			bind:addSomeone
			onAddPartner={() => void addPartner()}
			onAddDependent={(relation) => void addDependent(relation)}
		/>
	{/if}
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
