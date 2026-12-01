<script lang="ts">
import {
	birthMonthOf,
	birthYearChoices,
	birthYearOf,
	lifeChoices,
	MONTHS,
} from "../../lib/view/start/defaults"
import { lifeLine, START_WORDS as W } from "../../lib/view/start/words"
import { ageOfSelect, type SetupPerson, yearOfSelect } from "../../lib/view/start/you"
import { INPUT, LABEL } from "../guided/styles"

interface Props {
	person: SetupPerson
	/** The As-of's year, which the birth-year labels count from. */
	asOf: string
	/** Whether the form may write. */
	editable: boolean
	onBorn: (year: number, month: string) => void
	onLife: (age: number) => void
	onRelation: (relation: "child" | "parent" | "other") => void
}

let { person, asOf, editable, onBorn, onLife, onRelation }: Props = $props()
const id = $derived(`you-${person.id}`)
const years = $derived(birthYearChoices(asOf, birthYearOf(person.born)))
const lives = $derived(lifeChoices(person.lifeExpectancy))
const RELATIONS = [
	{ value: "child" as const, label: W.child },
	{ value: "parent" as const, label: W.parent },
	{ value: "other" as const, label: W.someoneElse },
]
</script>

<div class="space-y-4">
	<div class="flex flex-wrap items-end gap-2">
		<div class="space-y-1.5">
			<label for="{id}-year" class={LABEL}
				>{person.role === "dependent" ? W.bornYear : W.born}</label
			>
			<select
				id="{id}-year"
				class={INPUT}
				disabled={!editable}
				value={String(birthYearOf(person.born))}
				onchange={(event) => onBorn(yearOfSelect(event.currentTarget.value), birthMonthOf(person.born))}
			>
				{#each years as choice (choice.value)}
					<option value={String(choice.value)}>{choice.label}</option>
				{/each}
			</select>
		</div>
		{#if person.role !== "dependent"}
			<div class="space-y-1.5">
				<label for="{id}-month" class={LABEL}>{W.birthMonth}</label>
				<select
					id="{id}-month"
					class={INPUT}
					disabled={!editable}
					value={birthMonthOf(person.born)}
					onchange={(event) => onBorn(birthYearOf(person.born), event.currentTarget.value)}
				>
					{#each MONTHS as choice (choice.value)}
						<option value={choice.value}>{choice.label}</option>
					{/each}
				</select>
			</div>
		{/if}
	</div>
	<div class="space-y-1.5">
		<label for="{id}-life" class={LABEL}>{W.planForLife}</label>
		<select
			id="{id}-life"
			class={INPUT}
			disabled={!editable}
			value={String(person.lifeExpectancy)}
			onchange={(event) => onLife(ageOfSelect(event.currentTarget.value))}
		>
			{#each lives as life (life)}
				<option value={String(life)}>{life}</option>
			{/each}
		</select>
		{#if person.role === "holder"}
			<p class="text-xs text-muted-foreground">{lifeLine(person.gender)}</p>
		{/if}
	</div>
	{#if person.role === "dependent"}
		<div class="space-y-1.5">
			<label for="{id}-relation" class={LABEL}>{W.whoAreThey}</label>
			<select
				id="{id}-relation"
				class={INPUT}
				disabled={!editable}
				value={person.relation}
				onchange={(event) => onRelation(event.currentTarget.value as "child" | "parent" | "other")}
			>
				{#each RELATIONS as choice (choice.value)}
					<option value={choice.value}>{choice.label}</option>
				{/each}
			</select>
		</div>
	{/if}
</div>
