<script lang="ts">
import type { MonthReadBlock } from "../../lib/view/cashflow/month-read"

interface Props {
	/** The status message or the failure the tab's read ended with. */
	block: Extract<MonthReadBlock, { kind: "status" | "failed" }>
	/** Asks the tab's one cache to read the month again. */
	onRetry: () => void
}

let { block, onRetry }: Props = $props()
</script>

{#if block.kind === "status"}
	<div class="min-h-[300px]">
		<p role="status" class="text-sm text-muted-foreground">{block.message}</p>
	</div>
{:else}
	<div role="alert" class="space-y-2 rounded-lg border border-destructive p-4 text-sm">
		<p>{block.message}</p>
		{#if block.retry}
			<button
				type="button"
				data-breakdown-retry
				onclick={onRetry}
				class="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			>
				Try again
			</button>
		{/if}
	</div>
{/if}
