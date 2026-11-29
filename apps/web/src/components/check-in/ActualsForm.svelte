<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import { actualsSession } from "../../client/record-actuals.svelte.js"
import type { ActualsSheet } from "../../lib/view/check-in/actuals-types"
import ActualsRow from "./ActualsRow.svelte"

interface Props {
	sheet: ActualsSheet
}

let { sheet }: Props = $props()
const options = $derived([
	{ value: "", label: "Choose an account" },
	...sheet.against.map((choice) => ({ value: choice.id, label: choice.name })),
])
</script>

<!-- The form: one account to post against, then an amount for each income and spending category. -->
<form
	aria-label="What happened this month"
	class="min-w-0 space-y-6"
	onsubmit={(event) => {
		event.preventDefault()
		void actualsSession.check(sheet)
	}}
>
	<p class="max-w-prose text-sm text-muted-foreground">
		Enter what came in and what went out in {sheet.month}. Leave a row blank to skip it.
	</p>
	<div class="space-y-1.5">
		<label for="actuals-against" class="block text-sm font-medium text-foreground">Post against</label>
		<select
			id="actuals-against"
			value={actualsSession.against}
			onchange={(event) => (actualsSession.against = event.currentTarget.value)}
			aria-invalid={actualsSession.problems.against ? "true" : undefined}
			aria-describedby={actualsSession.problems.against ? "actuals-against-problem" : undefined}
			class="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
		>
			{#each options as option (option.value)}
				<option value={option.value}>{option.label}</option>
			{/each}
		</select>
		{#if actualsSession.problems.against}
			<p id="actuals-against-problem" role="alert" class="text-sm text-destructive">
				{actualsSession.problems.against}
			</p>
		{/if}
	</div>
	{#each sheet.groups as group (group.key)}
		<div class="min-w-0 space-y-1">
			<h3 class="text-sm font-medium">{group.title}</h3>
			<ul class="min-w-0 divide-y divide-border">
				{#each group.rows as row (row.id)}<ActualsRow {row} />{/each}
			</ul>
		</div>
	{/each}
	{#if actualsSession.problems.general}
		<p role="alert" class="text-sm text-destructive">{actualsSession.problems.general}</p>
	{/if}
	<div class="sticky -bottom-5 -mx-5 -mb-5 border-t border-border bg-card px-5 pt-4 pb-5">
		<button
			type="submit"
			disabled={editSession.busy}
			class="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
		>
			{editSession.busy ? "Checking…" : "Check before saving"}
		</button>
	</div>
</form>
