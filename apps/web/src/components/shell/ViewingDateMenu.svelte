<script lang="ts">
import { formatMonth } from "../../lib/format"
import { type JumpOption, jumpMatches } from "../../lib/view/viewing-date/jump"
import type { ViewingRange } from "../../lib/view/viewing-date/range"
import ViewingDateOptions from "./ViewingDateOptions.svelte"

interface Props {
	/** The viewing month on screen, `YYYY-MM`. */
	month: string
	/** The named jumps the Snapshot offers. */
	options: readonly JumpOption[]
	/** The months the Snapshot allows. */
	range: ViewingRange
	/** Sets the month a person picked, already clamped to the range. */
	onPick: (month: string) => unknown
}

let { month, options, range, onPick }: Props = $props()
let draft = $state<string | null>(null)
let open = $state(false)
let active = $state(-1)
let input: HTMLInputElement | undefined = $state()
const closed = $derived(`${formatMonth(month)}${month === range.asOf ? " · today" : ""}`)
const shown = $derived(draft ?? closed)
const matches = $derived(jumpMatches(draft ?? "", options, range))
const listed = $derived(open && matches.length > 0)

function dismiss(): void {
	draft = null
	open = false
	active = -1
}

function move(delta: number): void {
	open = true
	if (matches.length === 0) {
		active = -1
		return
	}
	const from = active < 0 ? (delta > 0 ? -1 : 0) : active
	active = (from + delta + matches.length) % matches.length
}

function pick(option: JumpOption): void {
	void onPick(option.month)
	dismiss()
}

/** Enter picks the active option, or the typed month when none is active; it never picks Today unasked. */
function choose(): void {
	const chosen = active >= 0 ? matches[active] : matches.find((one) => one.kind === "typed")
	if (chosen !== undefined) pick(chosen)
}

function keydown(event: KeyboardEvent): void {
	const key = event.key
	if (key === "ArrowDown" || key === "ArrowUp") {
		event.preventDefault()
		move(key === "ArrowDown" ? 1 : -1)
		return
	}
	if (key === "Enter") {
		event.preventDefault()
		choose()
		return
	}
	if (key === "Escape") {
		event.preventDefault()
		dismiss()
		return
	}
	if (key === "Tab") dismiss()
}
</script>

<!-- One searchable menu for the viewing date (web ADR 0037), at the right of the plan button in the top bar. -->
<div data-viewing-date role="group" aria-label="Viewing date" class="relative shrink-0 print:hidden">
	<label class="sr-only" for="viewing-date-input">Viewing date</label>
	<input
		bind:this={input}
		id="viewing-date-input"
		role="combobox"
		type="text"
		aria-autocomplete="list"
		aria-expanded={listed}
		aria-controls={listed ? "viewing-date-list" : undefined}
		aria-activedescendant={active >= 0 ? `viewing-date-option-${active}` : undefined}
		class="w-36 rounded-md border border-border bg-card px-2 py-1.5 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
		value={shown}
		onfocus={() => {
			open = true
			input?.select()
		}}
		oninput={(event) => {
			draft = event.currentTarget.value
			open = true
			active = -1
		}}
		onclick={() => (open = true)}
		onkeydown={keydown}
		onblur={dismiss}
	/>
	{#if listed}
		<ViewingDateOptions options={matches} {active} {pick} />
	{/if}
</div>
