<script lang="ts">
import type { ProjectionRun } from "../../lib/contract"
import { demoMonthsNote } from "../../lib/view/cashflow/demo-months"
import type { ReadBlock } from "../../lib/view/cashflow/span-read"
import SiteLink from "../ui/SiteLink.svelte"

interface Props {
	/** The status, the Demo's missing months, or the failure the tab's read ended with. */
	block: Extract<ReadBlock, { kind: "status" | "notInDemo" | "failed" }>
	/** The run and month the note names, from the page. */
	run: ProjectionRun
	month: string
	/** Asks the tab's one cache to read the month again. */
	onRetry: () => void
}

let { block, run, month, onRetry }: Props = $props()
</script>

{#if block.kind === "status"}
	<div class="min-h-[300px]">
		<p role="status" class="text-sm text-muted-foreground">{block.message}</p>
	</div>
{:else if block.kind === "notInDemo"}
	{@const note = demoMonthsNote(run, month)}
	<div class="space-y-2 rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
		<p>{note.sentence}</p>
		{#if note.link}
			<SiteLink
				href={note.href}
				class="text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			>
				{note.link}
			</SiteLink>
		{/if}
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
