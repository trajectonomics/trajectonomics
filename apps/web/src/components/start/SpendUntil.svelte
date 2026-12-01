<script lang="ts">
import { CHILD_UNTIL_AGES } from "../../lib/view/start/spend"
import { turnsAt } from "../../lib/view/start/spend-words"
import { START_WORDS as W } from "../../lib/view/start/words"
import { ageOfSelect } from "../../lib/view/start/you"
import { INPUT, LABEL } from "../guided/styles"

interface Props {
	/** The select's id, which its label names. */
	id: string
	label: string
	/** The stored age, or null for a cost that runs to the end of the dependent's life. */
	age: number | null
	editable: boolean
	onChange: (age: number) => void
}

let { id, label, age, editable, onChange }: Props = $props()

/** The design's ages, with a stored age the design does not list kept as its own option so it round-trips. */
const ages = $derived(
	age === null || (CHILD_UNTIL_AGES as readonly number[]).includes(age)
		? [...CHILD_UNTIL_AGES]
		: [...CHILD_UNTIL_AGES, age].sort((a, b) => a - b),
)
</script>

{#if age === null}
	<div class="space-y-1.5">
		<span class={LABEL}>{label}</span>
		<p class="text-sm">{W.forLife}</p>
	</div>
{:else}
	<div class="space-y-1.5">
		<label for={id} class={LABEL}>{label}</label>
		<select
			{id}
			class={INPUT}
			disabled={!editable}
			value={String(age)}
			onchange={(event) => onChange(ageOfSelect(event.currentTarget.value))}
		>
			{#each ages as option (option)}
				<option value={String(option)}>{turnsAt(option)}</option>
			{/each}
		</select>
	</div>
{/if}
