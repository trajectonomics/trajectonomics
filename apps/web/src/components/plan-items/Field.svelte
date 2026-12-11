<script lang="ts">
import { lostWindow, maskedFocus } from "../../client/masked-focus.js"
import { preferences } from "../../client/preferences.svelte.js"
import { maskMoney } from "../../lib/format"
import { describedBy, fieldChoices, moneyDraft } from "../../lib/view/plan-items/field"
import type { Choice } from "../../lib/view/plan-items/options"

interface Props {
	/** The field's id: its label names it, and its problem is described by it. */
	id: string
	label: string
	/** The text the field holds. A select holds one of its choices' values. */
	value?: string
	/** The choices of a select; a text field when none is given. */
	options?: readonly Choice[]
	/** The keyboard the field asks for, such as the decimal keypad for an amount or the numeric one for a count. */
	inputmode?: "decimal" | "numeric" | "text"
	/** The message at this field: the form's own problem, or the CLI's refusal of it. */
	problem?: string | undefined
	/** A short hint under the label, such as the form a date takes. */
	hint?: string | undefined
	/** Whether the field is read-only here, such as a date a household pins. */
	disabled?: boolean
	/** Whether the field holds a money amount, which Hide amounts masks while it is not focused. */
	money?: boolean
}

let {
	id,
	label,
	value = $bindable(""),
	options,
	inputmode = "text",
	problem,
	hint,
	disabled = false,
	money = false,
}: Props = $props()

const choices = $derived(fieldChoices(options, value))
let focused = $state(false)
let undone = $state<readonly string[] | null>(null) // The drafts Undo took away, oldest first; only a Redo puts one back.
/** True while the digits show as the mask: a focused field shows the real value, so the person can edit it. */
const masked = $derived(money && preferences.hidden && !focused && value.trim() !== "")
const shown = $derived(masked ? maskMoney(value) : value)

/** The draft a typed value makes: a hidden amount's Undo and Redo are read for what they mean, and a script's input is masked again. */
function onInput(event: Event & { currentTarget: HTMLInputElement }): void {
	const field = event.currentTarget
	const typed = field.value
	const inputType = event instanceof InputEvent ? event.inputType : ""
	const next = money
		? moneyDraft(value, undone, typed, inputType, preferences.hidden)
		: { draft: typed, undone: null }
	undone = next.undone
	const caret = (field.selectionStart ?? typed.length) - (typed.length - next.draft.length)
	value = next.draft
	if (masked) field.value = shown
	else if (next.draft !== typed) {
		field.value = shown
		field.setSelectionRange(caret, caret)
	}
}

const described = $derived(describedBy(id, { hint, problem, masked }))
</script>

<div class="space-y-1.5">
	<label for={id} class="block text-sm font-medium text-foreground">{label}</label>
	{#if hint}<p id="{id}-hint" class="text-xs text-muted-foreground">{hint}</p>{/if}
	{#if choices}
		<select
			{id}
			{disabled}
			bind:value
			aria-invalid={problem ? "true" : undefined}
			aria-describedby={described}
			class="w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
		>
			{#each choices as option (option.value)}
				<option value={option.value}>{option.label}</option>
			{/each}
		</select>
	{:else}
		<input
			{id}
			{disabled}
			value={shown}
			oninput={onInput}
			onfocus={() => (focused = true)}
			onblur={(event) => {
				// A blur while the field is still active is the window losing focus, so the digits stay shown.
				if (!lostWindow(event.currentTarget)) focused = false
			}}
			use:maskedFocus={() => money && preferences.hidden && value.trim() !== ""}
			{inputmode}
			autocomplete="off"
			aria-invalid={problem ? "true" : undefined}
			aria-describedby={described}
			class="w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
		/>
	{/if}
	{#if masked}<span id="{id}-masked" class="sr-only">Amount hidden. Select the field to see and edit it.</span>{/if}
	{#if problem}<p id="{id}-problem" role="alert" class="text-sm text-destructive">{problem}</p>{/if}
</div>
