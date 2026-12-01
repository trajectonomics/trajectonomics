<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import { HINT, INPUT, LABEL } from "../guided/styles"
import FieldProblem from "./FieldProblem.svelte"

interface Props {
	id: string
	label: string
	/** The count the card claims now. */
	count: number
	/** The highest count the select offers. */
	top: number
	hint: string
	/** Why a stored claim keeps this count on offer, or null while the household accounts for it. */
	storedLine: string | null
	editable: boolean
	problem: string | null
	refusal: SetupRefusal | null
	onCount: (value: string) => void
}

let { id, label, count, top, hint, storedLine, editable, problem, refusal, onCount }: Props =
	$props()
</script>

<div class="space-y-1.5">
	<label for={id} class={LABEL}>{label}</label>
	<select
		{id}
		class={INPUT}
		disabled={!editable}
		value={String(count)}
		onchange={(event) => onCount(event.currentTarget.value)}
	>
		{#each Array.from({ length: top + 1 }, (_, i) => i) as option (option)}
			<option value={String(option)}>{option}</option>
		{/each}
	</select>
	<p class={HINT}>{hint}</p>
	{#if storedLine !== null}<p class={HINT}>{storedLine}</p>{/if}
	<FieldProblem id="{id}-problem" {problem} {refusal} />
</div>
