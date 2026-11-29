<script lang="ts">
import { tick } from "svelte"
import type { MilestoneJumps } from "../../lib/view/milestones/jumps"
import { pickerModel, pickMonth } from "../../lib/view/viewing-date/picker"
import type { ViewingRange } from "../../lib/view/viewing-date/range"
import MilestoneJumpsButton from "./MilestoneJumpsButton.svelte"

interface Props {
	/** The viewing month on screen, `YYYY-MM`. */
	month: string
	/** The months the Snapshot allows. */
	range: ViewingRange
	/** Sets the month a person picked, already clamped to the range. */
	onPick: (month: string) => unknown
	/** The reached Milestones of the selected plan; absent when it states none. */
	jumps?: MilestoneJumps | null
}

/** The viewing date's two native selects and its Today button (web ADR 0033): a month and a year, never a text field. */
let { month, range, onPick, jumps = null }: Props = $props()
const model = $derived(pickerModel(month, range))
let yearSelect: HTMLSelectElement | undefined = $state()
const FIELD =
	"rounded-md border border-border bg-card px-2 py-1.5 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"

/** Going back to today removes the button itself, so the focus moves to the year select rather than to the page. */
async function today(): Promise<void> {
	await onPick(range.asOf)
	await tick()
	yearSelect?.focus()
}
</script>

<div
	role="group"
	aria-label="Viewing date"
	data-viewing-date
	class="flex flex-wrap items-center justify-end gap-2 print:hidden"
>
	{#if jumps !== null}
		<MilestoneJumpsButton {jumps} {month} {onPick} />
	{/if}
	<label class="sr-only" for="viewing-month-select">Month</label>
	<select
		id="viewing-month-select"
		class={FIELD}
		value={model.monthValue}
		onchange={(event) => onPick(pickMonth(model.yearValue, event.currentTarget.value, range))}
	>
		{#each model.months as one (one.value)}
			<option value={one.value} disabled={one.disabled}>{one.label}</option>
		{/each}
	</select><label class="sr-only" for="viewing-year-select">Year</label><select
		id="viewing-year-select"
		bind:this={yearSelect}
		class={FIELD}
		value={model.yearValue}
		onchange={(event) => onPick(pickMonth(event.currentTarget.value, model.monthValue, range))}
	>
		{#each model.years as one (one.value)}
			<option value={one.value}>{one.label}</option>
		{/each}
	</select>
	{#if model.moved}
		<button type="button" class={FIELD} onclick={() => void today()}>Today</button>
	{/if}
</div>
