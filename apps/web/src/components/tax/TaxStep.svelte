<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import { hiddenByMvp, ONE_PLAN_MVP } from "../../lib/view/mvp"
import { stepTitle, type TaxStep } from "../../lib/view/tax/steps"
import Money from "../ui/Money.svelte"
import SiteLink from "../ui/SiteLink.svelte"
import StateIcon from "../ui/StateIcon.svelte"

interface Props {
	step: TaxStep
	skipped: boolean
	onSkip: (key: string, skipped: boolean) => void
}

let { step, skipped = false, onSkip }: Props = $props()
const done = $derived(step.state === "done")
const title = $derived(stepTitle(step, preferences.hidden))
const hiddenLink = $derived(hiddenByMvp(step.href.split(/[?#]/)[0] ?? step.href) && ONE_PLAN_MVP)
const detail = $derived.by(() => {
	if (step.kind === "fund") return done ? step.why : step.person
	if (step.kind === "choose") return "RMF, ThaiESG and other retirement funds"
	return done ? "In your plan" : `Not in your plan yet: ${step.missing.join(", ")}`
})
</script>

{#snippet titleLink()}
	{#if step.kind === "fund" && !done}
		Put up to <Money amount={step.extra} /> more into {step.name}
	{:else if step.kind === "fund"}
		{step.name}
	{:else if step.kind === "choose"}
		Choose the funds to check
	{:else}
		{step.title}
	{/if}
{/snippet}

<!-- One step: its state as a shape, its title as a link, and the saving and Skip control at the right. -->
<li class={skipped ? "flex gap-3 opacity-60" : "flex gap-3"}>
	<div class="mt-0.5 shrink-0">
		{#if done}
			<StateIcon state="ok" label="Done" />
		{:else}
			<span
				role="img"
				aria-label="To do"
				class="block size-5 rounded-full border-2 border-muted-foreground/50"
			></span>
		{/if}
	</div>
	<div class="min-w-0 flex-1">
		<!-- One-plan MVP: hidden while ONE_PLAN_MVP is on (web ADR 0049). -->
		{#if hiddenLink}
			<span class="font-medium">{@render titleLink()}</span>
		{:else}
			<SiteLink
				href={step.href}
				class="font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			>
				{@render titleLink()}
			</SiteLink>
		{/if}
		{#if detail}
			<p class="text-sm text-muted-foreground">{detail}</p>
		{/if}
	</div>
	<div class="flex shrink-0 flex-col items-end gap-1">
		{#if step.kind === "fund" && !done && step.saving !== null}
			<span class="text-success font-medium">Save <Money amount={step.saving} /></span>
		{/if}
		{#if done}
			<StateIcon state="ok" />
		{:else}
			<button
				type="button"
				data-tax-skip
				aria-label={skipped ? `Undo skip: ${title}` : `Skip: ${title}`}
				class="text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
				onclick={() => onSkip(step.key, !skipped)}
			>
				{skipped ? "Undo skip" : "Skip"}
			</button>
		{/if}
	</div>
</li>
