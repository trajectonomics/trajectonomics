<script lang="ts">
import { addedPerson, focusAddButton, focusPersonName } from "../../client/start-you-focus"
import { dependentsOf, holderOf, partnerOf, type SetupPerson } from "../../lib/view/start/you"
import AddPeople from "./AddPeople.svelte"
import PersonCard from "./PersonCard.svelte"

interface Props {
	people: readonly SetupPerson[]
	/** The As-of's year, which the birth-year labels count from. */
	asOf: string
	/** Whether the form may write. */
	editable: boolean
	/** The person the refusal names, whose card then describes the alert; null for none. */
	problemId: string | null
	onName: (id: string, name: string) => void
	onGender: (id: string, gender: "woman" | "man" | undefined) => void
	onBorn: (id: string, year: number, month: string) => void
	onLife: (id: string, age: number) => void
	onRelation: (id: string, relation: "child" | "parent" | "other") => void
	onAddPartner: () => void
	onAddDependent: (relation: "child" | "parent" | "other") => void
	onRemove: (id: string) => void
}

let {
	people,
	asOf,
	editable,
	problemId,
	onName,
	onGender,
	onBorn,
	onLife,
	onRelation,
	onAddPartner,
	onAddDependent,
	onRemove,
}: Props = $props()
const holder = $derived(holderOf(people))
const partner = $derived(partnerOf(people))
const dependents = $derived(dependentsOf(people))
let addSomeone = $state<HTMLButtonElement>()

/** Adds the one partner, then puts the caret in their Name. */
async function addPartner(): Promise<void> {
	onAddPartner()
	await focusPersonName("partner")
}

/** Adds a dependent of the chosen relation, then puts the caret in the new Name. */
async function addDependent(relation: "child" | "parent" | "other"): Promise<void> {
	const before = new Set(people.map((person) => person.id))
	onAddDependent(relation)
	const added = await addedPerson(before, people)
	if (added !== undefined) await focusPersonName(added.id)
}

/** Removes a person, then hands focus to the button that can add one back. */
async function remove(id: string): Promise<void> {
	onRemove(id)
	await focusAddButton(addSomeone)
}
</script>

{#snippet card(person: SetupPerson)}
	<PersonCard
		{person}
		{asOf}
		{editable}
		problem={problemId === person.id}
		onName={(name) => onName(person.id, name)}
		onGender={(gender) => onGender(person.id, gender)}
		onBorn={(year, month) => onBorn(person.id, year, month)}
		onLife={(age) => onLife(person.id, age)}
		onRelation={(relation) => onRelation(person.id, relation)}
		onRemove={() => void remove(person.id)}
	/>
{/snippet}

<div class="space-y-6">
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
</div>
