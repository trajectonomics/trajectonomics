<script lang="ts">
import type { AccuracyChecklist } from "../../lib/view/assumed/checklist"
import AccuracyStep from "./AccuracyStep.svelte"

interface Props {
	/** Null for a plan whose assumed values cannot be read, and then nothing is drawn. */
	checklist: AccuracyChecklist | null
}

let { checklist }: Props = $props()

const width = $derived(
	checklist === null ? "0%" : `${((checklist.done / checklist.total) * 100).toFixed(1)}%`,
)
const link =
	"inline-block rounded-sm text-sm text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
</script>

<!-- A quiet checklist directly under the answer: each unticked step is its own link, so the card has no stretched
link of its own (web ADR 0032). The bar counts steps, never money. -->
{#if checklist}
	<section
		aria-labelledby="assumed-card-title"
		class="min-w-0 rounded-lg border border-border bg-info-soft p-4 sm:p-5"
	>
		<div class="min-w-0 space-y-2">
			<h2 id="assumed-card-title" class="text-base font-semibold">Make this plan more accurate</h2>
			<div class="space-y-1.5">
				<p class="text-sm text-muted-foreground tabular-nums">
					{checklist.done} of {checklist.total} done
				</p>
				<div
					role="progressbar"
					aria-label="Steps done"
					aria-valuenow={checklist.done}
					aria-valuemin="0"
					aria-valuemax={checklist.total}
					class="h-1.5 rounded bg-muted"
				>
					<div class="h-full rounded bg-success" style:width={width}></div>
				</div>
			</div>
			{#if checklist.complete}
				<p class="rounded-md bg-success-soft px-2 py-1 text-sm text-success">
					Your plan uses your own numbers
				</p>
			{:else}
				<ul class="space-y-1">
					{#each checklist.steps as step (step.key)}
						<AccuracyStep {step} />
					{/each}
				</ul>
			{/if}
			{#if checklist.listHref}
				<a href={checklist.listHref} class={link}>What this plan assumes →</a>
			{/if}
		</div>
	</section>
{/if}
