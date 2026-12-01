<script lang="ts">
import { tick } from "svelte"
import type { FieldProblems } from "../../lib/view/start/form"
import type { Refusal } from "../../lib/view/start/refusal"
import type { Tile } from "../../lib/view/start/tiles"
import { START_WORDS as W } from "../../lib/view/start/words"
import { INPUT, LABEL, PRIMARY } from "../guided/styles"
import AccountValueField from "./AccountValueField.svelte"
import FieldProblem from "./FieldProblem.svelte"
import FormRefusal from "./FormRefusal.svelte"
import SavingOff from "./SavingOff.svelte"

interface Props {
	/** The tile whose account the form names and sends. */
	tile: Tile
	name: string
	value: string
	/** What the client found wrong with the last submit. */
	problems: FieldProblems
	/** The CLI's or the page's refusal of the last Edit, at the field it names. */
	refusal: Refusal | null
	busy: boolean
	/** Whether Add may run: an editable page with no Edit in flight and nothing unread. */
	canSave: boolean
	/** Whether this page may write at all. */
	editable: boolean
	onName: (value: string) => void
	onValue: (value: string) => void
	onSubmit: () => void
	onClose: () => void
}

let {
	tile,
	name,
	value,
	problems,
	refusal,
	busy,
	canSave,
	editable,
	onName,
	onValue,
	onSubmit,
	onClose,
}: Props = $props()
let nameField: HTMLInputElement | undefined = $state()
const nameProblem = $derived(problems.name ?? null)
const valueProblem = $derived(problems.value ?? null)
const nameRefusal = $derived(refusal !== null && refusal.field === "name" ? refusal : null)
const valueRefusal = $derived(refusal !== null && refusal.field === "value" ? refusal : null)
const formRefusal = $derived(refusal !== null && refusal.field === null ? refusal : null)
const nameDescribed = $derived(nameProblem !== null || nameRefusal !== null)

/** Whether Enter submits, and Escape closes the form and hands focus back to its tile. */
function pressed(event: KeyboardEvent): void {
	if (event.key !== "Escape") return
	event.preventDefault()
	onClose()
}

// Opening a tile, or picking another one, puts the caret in the name and selects its default.
$effect(() => {
	void tile.id
	void tick().then(() => {
		nameField?.focus()
		nameField?.select()
	})
})
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<form novalidate aria-labelledby="start-form-title" class="space-y-3" onkeydown={pressed}
	onsubmit={(event) => {
		event.preventDefault()
		onSubmit()
	}}>
	<h2 id="start-form-title" class="text-base font-semibold">{tile.label}</h2>
	<div class="space-y-1.5">
		<label for="start-name" class={LABEL}>{W.name}</label>
		<input
			bind:this={nameField}
			id="start-name"
			class={INPUT}
			autocomplete="off"
			value={name}
			oninput={(event) => onName(event.currentTarget.value)}
			aria-invalid={nameDescribed ? "true" : undefined}
			aria-describedby={nameDescribed ? "start-name-problem" : undefined}
		/>
		<FieldProblem id="start-name-problem" problem={nameProblem} refusal={nameRefusal} />
	</div>
	<AccountValueField id="start" {tile} {value} {editable} problem={valueProblem} refusal={valueRefusal} {onValue} />
	{#if formRefusal !== null}<FormRefusal refusal={formRefusal} />{/if}
	<button type="submit" class={PRIMARY} disabled={!canSave}>{busy ? W.adding : W.add}</button>
</form>
{#if !editable}<SavingOff />{/if}
