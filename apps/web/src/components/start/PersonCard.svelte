<script lang="ts">
import { START_WORDS as W } from "../../lib/view/start/words"
import type { SetupPerson } from "../../lib/view/start/you"
import { BUTTON, INPUT, LABEL } from "../guided/styles"
import GenderChoice from "./GenderChoice.svelte"
import PersonChoices from "./PersonChoices.svelte"

interface Props {
	person: SetupPerson
	/** The As-of's year, which the birth-year labels count from. */
	asOf: string
	/** Whether the form may write; the hosted Demo draws every control read-only. */
	editable: boolean
	/** True when a refusal named this person, whose fields then describe the alert. */
	problem?: boolean
	onName: (name: string) => void
	onGender: (gender: "woman" | "man" | undefined) => void
	onBorn: (year: number, month: string) => void
	onLife: (age: number) => void
	onRelation: (relation: "child" | "parent" | "other") => void
	onRemove: () => void
}

let {
	person,
	asOf,
	editable,
	problem = false,
	onName,
	onGender,
	onBorn,
	onLife,
	onRelation,
	onRemove,
}: Props = $props()
const id = $derived(`you-${person.id}`)
const RELATIONS = [
	{ value: "child" as const, label: W.child },
	{ value: "parent" as const, label: W.parent },
	{ value: "other" as const, label: W.someoneElse },
]
/** The card's title: the partner, or the dependent's relation; the holder's fields stand on their own. */
const legend = $derived(
	person.role === "partner"
		? W.partner
		: person.role === "dependent"
			? RELATIONS.find((one) => one.value === person.relation)?.label
			: null,
)
const nameLabel = $derived(
	person.role === "holder" ? W.yourName : person.role === "partner" ? W.partnerName : W.name,
)
const placeholder = $derived(person.role === "holder" ? W.namePlaceholder : "")
const removeName = $derived(person.name.trim() === "" ? legend : person.name)
</script>

<fieldset
	class={legend === null ? "space-y-4" : "space-y-4 rounded-lg border border-border p-4"}
	disabled={!editable}
	aria-describedby={problem ? "setup-you-refusal" : undefined}
>
	{#if legend !== null}<legend class="px-1 text-sm font-semibold">{legend}</legend>{/if}
	<div class="space-y-1.5">
		<label for="{id}-name" class={LABEL}>{nameLabel}</label>
		<input
			id="{id}-name"
			class={INPUT}
			autocomplete="off"
			maxlength="80"
			disabled={!editable}
			value={person.name}
			{placeholder}
			oninput={(event) => onName(event.currentTarget.value)}
			onblur={(event) => {
				if (event.currentTarget.value !== person.name) onName(event.currentTarget.value)
			}}
		/>
	</div>
	{#if person.role !== "dependent"}
		<GenderChoice {id} gender={person.gender} {editable} {onGender} />
	{/if}
	<PersonChoices {person} {asOf} {editable} {onBorn} {onLife} {onRelation} />
	{#if person.role !== "holder"}
		<button
			type="button"
			class={BUTTON}
			disabled={!editable}
			aria-label="{W.remove} {removeName}"
			onclick={onRemove}
		>
			{W.remove}
		</button>
	{/if}
</fieldset>
