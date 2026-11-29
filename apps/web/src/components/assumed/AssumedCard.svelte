<script lang="ts">
import type { AccuracyChecklist } from "../../lib/view/assumed/checklist"
import AccuracyStep from "./AccuracyStep.svelte"

interface Props {
	/** Null for a plan whose assumed values cannot be read, and then nothing is drawn. */
	checklist: AccuracyChecklist | null
}

let { checklist }: Props = $props()

const width = $derived(`${checklist?.percent ?? 0}%`)
// Open steps lead; the ticked ones fold away so the summary below stays on the first screen.
const todo = $derived(checklist?.steps.filter((step) => !step.done) ?? [])
const done = $derived(checklist?.steps.filter((step) => step.done) ?? [])
const link =
	"inline-block rounded-sm text-sm text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
</script>

<!-- A quiet checklist directly under the answer: each unticked step is its own link, so the card has no stretched
link of its own (web ADR 0032). Done steps fold under a disclosure. The bar counts steps, never money. -->
{#if checklist}
	<section
		aria-labelledby="assumed-card-title"
		class="min-w-0 rounded-lg border border-border bg-info-soft p-4 sm:p-5"
	>
		<div class="min-w-0 space-y-2">
			<div class="flex flex-wrap items-baseline justify-between gap-x-3">
				<h2 id="assumed-card-title" class="text-base font-semibold">Make this plan more accurate</h2>
				<p class="text-sm text-muted-foreground tabular-nums">
					{checklist.done} of {checklist.total} done
				</p>
			</div>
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
			{#if checklist.complete}
				<p class="rounded-md bg-success-soft px-2 py-1 text-sm text-success">
					Your plan uses your own numbers
				</p>
			{:else}
				<ul class="space-y-1">
					{#each todo as step (step.key)}
						<AccuracyStep {step} />
					{/each}
				</ul>
			{/if}
			<div class="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
				{#if !checklist.complete && done.length > 0}
					<details class="min-w-0">
						<summary
							class="cursor-pointer rounded-sm text-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
						>
							Show the {done.length} done
						</summary>
						<ul class="mt-1 space-y-1">
							{#each done as step (step.key)}
								<AccuracyStep {step} />
							{/each}
						</ul>
					</details>
				{/if}
				{#if checklist.listHref}
					<a href={checklist.listHref} class={link}>What this plan assumes →</a>
				{/if}
			</div>
		</div>
	</section>
{/if}
