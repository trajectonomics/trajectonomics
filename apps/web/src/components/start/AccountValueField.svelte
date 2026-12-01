<script lang="ts">
import type { RefusalWords } from "../../lib/view/start/refusal"
import type { Tile } from "../../lib/view/start/tiles"
import { START_WORDS as W } from "../../lib/view/start/words"
import { INPUT, LABEL } from "../guided/styles"
import FieldProblem from "./FieldProblem.svelte"

interface Props {
	/** The field id, which its label and its message name. */
	id: string
	/** The tile whose account is being added: a debt asks what is still owed. */
	tile: Tile
	value: string
	/** Whether the page may write; a read-only page draws the value disabled. */
	editable: boolean
	problem: string | null
	refusal: RefusalWords | null
	onValue: (value: string) => void
}

let { id, tile, value, editable, problem, refusal, onValue }: Props = $props()
const described = $derived(problem !== null || refusal !== null)
</script>

<div class="space-y-1.5">
	<label for="{id}-value" class={LABEL}>{tile.side === "have" ? W.worth : W.stillOwed}</label>
	<input
		id="{id}-value"
		class={INPUT}
		inputmode="decimal"
		autocomplete="off"
		disabled={!editable}
		{value}
		oninput={(event) => onValue(event.currentTarget.value)}
		aria-invalid={described ? "true" : undefined}
		aria-describedby={described ? `${id}-value-problem` : undefined}
	/>
	<FieldProblem id="{id}-value-problem" {problem} {refusal} />
</div>
