<script lang="ts">
import { tick } from "svelte"
import { preferences } from "../../client/preferences.svelte.js"
import { taxSkips } from "../../client/tax-skips.svelte.js"
import type { Snapshot } from "../../lib/contract"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import { skipKey, splitSkipped } from "../../lib/view/tax/skips"
import { stepTitle, taxStepsOf } from "../../lib/view/tax/steps"
import Money from "../ui/Money.svelte"
import SiteLink from "../ui/SiteLink.svelte"
import StateIcon from "../ui/StateIcon.svelte"
import TaxStep from "./TaxStep.svelte"

interface Props {
	snapshot: Snapshot
	plan: string
	filer: string | null
	month: string
}

let { snapshot, plan, filer, month }: Props = $props()
let showSkipped = $state(false)
let said = $state("")
let toggle: HTMLButtonElement | undefined = $state()
const view = $derived(taxStepsOf(snapshot, plan, filer, month))
const parts = $derived(view === null ? null : splitSkipped(view.steps, taxSkips.keys, view.planKey))
const skippedSteps = $derived(new Set(parts?.skipped ?? []))
const allSkipped = $derived(parts !== null && parts.shown.length === 0)
const allDone = $derived(parts !== null && !allSkipped && parts.done === parts.total)

// A skip hides its row and the Skip button with it, so focus moves to the toggle that can show it again.
async function onSkip(key: string, skipped: boolean): Promise<void> {
	if (view === null) return
	taxSkips.set(skipKey(view.planKey, key), skipped)
	const step = view.steps.find((one) => one.key === key)
	const title = step === undefined ? "" : stepTitle(step, preferences.hidden)
	said = skipped ? `Skipped: ${title}` : `Back on the list: ${title}`
	if (skipped && !showSkipped) {
		await tick()
		toggle?.focus()
	}
}
</script>

<!-- The checklist under the focus point: what is left to do, and what this browser has skipped. -->
{#if view !== null && parts !== null}
	<section id="tax-steps" class="rounded-lg border border-border p-4 sm:p-5">
		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<h2 class="text-base font-semibold">Lower your tax</h2>
			{#if view.saving !== null}
				<p class="text-sm text-muted-foreground">
					Up to <Money amount={view.saving} currency={view.currency} compact />
				</p>
			{/if}
		</div>
		{#if allSkipped}
			<p class="mt-3 text-sm text-muted-foreground">Every step skipped</p>
		{:else if allDone}
			<p class="mt-3 flex items-center gap-2 text-sm font-medium">
				<StateIcon state="done" /> Every step done
			</p>
		{:else}
			<p class="mt-3 text-sm text-muted-foreground">
				{parts.done} of {parts.total} done
			</p>
			<div
				class="mt-2 h-1.5 rounded bg-muted"
				role="progressbar"
				aria-label="Steps done"
				aria-valuenow={parts.done}
				aria-valuemin={0}
				aria-valuemax={parts.total}
			>
				<div class="h-1.5 rounded bg-success" style={`width: ${Math.round(parts.progress * 100)}%`}
				></div>
			</div>
		{/if}
		<ol class="mt-4 space-y-3">
			{#each view.steps as step (step.key)}
				{#if showSkipped || !skippedSteps.has(step)}
					<TaxStep {step} skipped={skippedSteps.has(step)} {onSkip} />
				{/if}
			{/each}
		</ol>
		<div class="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
			<button bind:this={toggle} type="button" aria-pressed={showSkipped} class="text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" onclick={() => (showSkipped = !showSkipped)}>
				{showSkipped ? "Hide skipped" : "Show skipped"} ({parts.skipped.length})
			</button>
			<!-- One-plan MVP: hidden while ONE_PLAN_MVP is on (web ADR 0051). -->
			{#if !ONE_PLAN_MVP}
				<SiteLink href="/optimize/allowances/" class="text-sm text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
					All allowances →
				</SiteLink>
			{/if}
		</div>
	</section>
	<p class="sr-only" role="status" data-tax-steps-status>{said}</p>
{/if}
