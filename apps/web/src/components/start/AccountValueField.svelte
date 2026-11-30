<script lang="ts">
import type { Refusal } from "../../lib/view/start/refusal"
import type { Tile } from "../../lib/view/start/tiles"
import { START_WORDS as W } from "../../lib/view/start/words"
import { INPUT, LABEL } from "../guided/styles"
import FieldProblem from "./FieldProblem.svelte"

interface Props {
	/** The tile whose account is being added: a debt asks what is still owed. */
	tile: Tile
	value: string
	problem: string | null
	refusal: Refusal | null
	onValue: (value: string) => void
}

let { tile, value, problem, refusal, onValue }: Props = $props()
const described = $derived(problem !== null || refusal !== null)
</script>

<div class="space-y-1.5">
	<label for="start-value" class={LABEL}>{tile.side === "have" ? W.worth : W.stillOwed}</label>
	<input
		id="start-value"
		class={INPUT}
		inputmode="decimal"
		autocomplete="off"
		{value}
		oninput={(event) => onValue(event.currentTarget.value)}
		aria-invalid={described ? "true" : undefined}
		aria-describedby={described ? "start-value-problem" : undefined}
	/>
	<FieldProblem id="start-value-problem" {problem} {refusal} />
</div>
