<script lang="ts">
import type { PreviewRow } from "../../lib/view/check-in/actuals-preview"

interface Props {
	rows: readonly PreviewRow[]
	busy: boolean
	onSave: () => void
	onBack: () => void
}

let { rows, busy, onSave, onBack }: Props = $props()
let status: HTMLParagraphElement | undefined = $state()
// The step replaced the button that had focus: move focus to what this step says.
$effect(() => status?.focus())
</script>

<!-- The dry run, read from traj's own answer: each amount and where it goes, before anything is written. -->
<div class="min-w-0 space-y-6">
	<p
		bind:this={status}
		role="status"
		tabindex="-1"
		class="text-sm font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
	>
		Here is what openretire would write. Nothing is saved yet.
	</p>
	<ul class="min-w-0 divide-y divide-border">
		{#each rows as row (row.key)}
			<li class="min-w-0 space-y-1 py-3 text-sm">
				<p class="flex flex-wrap items-baseline justify-between gap-x-3">
					<span class="min-w-0 truncate font-medium text-foreground">{row.name}</span>
					<span data-cli class="shrink-0 text-foreground">{row.amount}</span>
				</p>
				<p class="text-xs text-muted-foreground">from {row.from} to {row.to}</p>
				{#if row.status}<p class="text-xs text-muted-foreground">{row.status}</p>{/if}
			</li>
		{/each}
	</ul>
	<div class="flex flex-wrap gap-2">
		<button
			type="button"
			onclick={onSave}
			disabled={busy}
			class="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
		>
			{busy ? "Saving…" : "Save to ledger"}
		</button>
		<button
			type="button"
			onclick={onBack}
			disabled={busy}
			class="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
		>
			Back
		</button>
	</div>
</div>
