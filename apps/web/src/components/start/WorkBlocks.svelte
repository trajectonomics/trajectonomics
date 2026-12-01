<script lang="ts">
import type { AddKind } from "../../client/start-work-actions"
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import { fallbackName } from "../../lib/view/start/avatar"
import { START_WORDS as W } from "../../lib/view/start/words"
import type { IncomeDraft, Work } from "../../lib/view/start/work"
import type { IncomeChange } from "../../lib/view/start/work-rows"
import type { SetupPerson } from "../../lib/view/start/you"
import WorkBlock from "./WorkBlock.svelte"

interface Props {
	/** The people, whose adults each get a block. */
	people: readonly SetupPerson[]
	/** The income rows, each listed in the block of the adult who owns it. */
	incomes: readonly IncomeDraft[]
	problems: ReadonlyMap<string, string>
	/** What the last Next was refused with, whose row then describes the note. */
	refusal: SetupRefusal | null
	editable: boolean
	onJob: (id: string, work: Work) => void
	onAdd: (id: string, kind: AddKind) => void
	onIncome: (id: string, change: IncomeChange) => void
	onRemove: (id: string) => void
}

let { people, incomes, problems, refusal, editable, onJob, onAdd, onIncome, onRemove }: Props =
	$props()
const adults = $derived(people.filter((person) => person.role !== "dependent"))
const holder = $derived(adults.find((person) => person.role === "holder") ?? null)
const partner = $derived(adults.find((person) => person.role === "partner") ?? null)

/** A person's name, or the fallback their role gives. */
function nameOf(person: SetupPerson): string {
	return person.name.trim() === "" ? fallbackName(person) : person.name.trim()
}

/** The rows one block lists: the ones its adult owns, and a shared row in the holder's block. */
function rowsOf(person: SetupPerson): readonly IncomeDraft[] {
	return incomes.filter(
		(row) => row.owner === person.id || (row.owner === "shared" && person.id === holder?.id),
	)
}

const holderName = $derived(holder === null ? W.you : nameOf(holder))
const partnerName = $derived(partner === null ? W.yourPartner : nameOf(partner))
</script>

<div class="space-y-6">
	{#each adults as person (person.id)}
		<WorkBlock
			{person}
			{holderName}
			{partnerName}
			hasPartner={partner !== null}
			incomes={rowsOf(person)}
			{problems}
			{refusal}
			{editable}
			onJob={(work) => onJob(person.id, work)}
			onAdd={(kind) => onAdd(person.id, kind)}
			{onIncome}
			{onRemove}
		/>
	{/each}
</div>
