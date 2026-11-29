<script lang="ts">
import { actualsSession } from "../../client/record-actuals.svelte.js"
import type { ActualsRow as Row } from "../../lib/view/check-in/actuals-types"

interface Props {
	row: Row
}

let { row }: Props = $props()
const typed = $derived(actualsSession.amounts[row.id] ?? "")
const problem = $derived(actualsSession.problems.rows[row.id])
</script>

<!-- One category: its ledger name and the amount as typed, with any refusal beside it. -->
<li class="min-w-0 space-y-1 py-2">
	<label for="actual-{row.id}" class="block min-w-0 truncate text-sm font-medium text-foreground">
		{row.name}
	</label>
	<input
		id="actual-{row.id}"
		value={typed}
		oninput={(event) => {
			actualsSession.amounts[row.id] = event.currentTarget.value
		}}
		inputmode="decimal"
		autocomplete="off"
		aria-invalid={problem ? "true" : undefined}
		aria-describedby={problem ? `actual-${row.id}-problem` : undefined}
		class="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
	/>
	{#if problem}
		<p id="actual-{row.id}-problem" role="alert" class="text-sm text-destructive">{problem}</p>
	{/if}
</li>
