<script lang="ts">
import type { ImportResult } from "../../lib/contract"
import type { PreviewRow } from "../../lib/view/check-in/actuals-preview"

interface Props {
	month: string
	imported: ImportResult
	rows: readonly PreviewRow[]
	onDone: () => void
}

let { month, imported, rows, onDone }: Props = $props()
</script>

<!-- What the import stated: the count traj gave, each row it wrote, and the close of the drawer. -->
<div class="min-w-0 space-y-6">
	<p role="status" class="text-sm font-medium text-foreground">
		Saved {imported.counts.added} entries to {month}.
	</p>
	<ul class="min-w-0 divide-y divide-border">
		{#each rows as row (row.key)}
			<li class="min-w-0 space-y-1 py-3 text-sm">
				<p class="flex flex-wrap items-baseline justify-between gap-x-3">
					<span class="min-w-0 truncate font-medium text-foreground">{row.name}</span>
					<span data-cli class="shrink-0">{row.amount}</span>
				</p>
				<p class="text-xs text-muted-foreground">from {row.from} to {row.to}</p>
				{#if row.status}<p class="text-xs text-muted-foreground">{row.status}</p>{/if}
			</li>
		{/each}
	</ul>
	<button
		type="button"
		onclick={onDone}
		class="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
	>
		Done
	</button>
</div>
