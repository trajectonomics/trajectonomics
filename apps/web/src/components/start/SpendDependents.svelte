<script lang="ts">
import type { DependentChange } from "../../client/start-spend-dependent"
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { SpendDependentRow } from "../../lib/view/start/spend"
import { START_WORDS as W } from "../../lib/view/start/words"
import type { SetupPerson } from "../../lib/view/start/you"
import SpendDependentRowView from "./SpendDependentRow.svelte"

interface Props {
	rows: readonly SpendDependentRow[]
	people: readonly SetupPerson[]
	hasPartner: boolean
	holderName: string
	partnerName: string
	problems: ReadonlyMap<string, string>
	refusal: SetupRefusal | null
	editable: boolean
	onDependent: (person: string, change: DependentChange) => void
}

let {
	rows,
	people,
	hasPartner,
	holderName,
	partnerName,
	problems,
	refusal,
	editable,
	onDependent,
}: Props = $props()
</script>

<!-- One cost row for each person the household looks after. -->
<fieldset class="space-y-4 rounded-lg border border-border p-4">
	<legend class="px-1 text-sm font-semibold">{W.costsForPeople}</legend>
	{#each rows as row (row.person)}
		{#if people.find((person) => person.id === row.person) !== undefined}
			<SpendDependentRowView
				{row}
				person={people.find((person) => person.id === row.person)!}
				{hasPartner}
				{holderName}
				{partnerName}
				{editable}
				problem={row.id === null ? null : (problems.get(row.id) ?? null)}
				refusal={row.id !== null && refusal?.row === row.id ? refusal : null}
				onChange={(change: DependentChange) => onDependent(row.person, change)}
			/>
		{/if}
	{/each}
</fieldset>
