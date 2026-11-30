<script lang="ts">
import {
	forwardPath,
	previousStep,
	START_STEP_WORDS,
	START_STEPS,
	type StartStep,
	stepNumber,
	stepPath,
} from "../../lib/view/start/steps"
import { START_WORDS as W } from "../../lib/view/start/words"
import { PRIMARY } from "../guided/styles"
import SiteLink from "../ui/SiteLink.svelte"
import SavingOff from "./SavingOff.svelte"
import StepBar from "./StepBar.svelte"

interface Props {
	/** The step this page asks. */
	step: StartStep
	/** Whether this page may write; the hosted Demo renders the layout with saving off. */
	editable: boolean
	/** The steps already done, which the bar links. */
	done: readonly StartStep[]
}

let { step, editable, done }: Props = $props()
const words = $derived(START_STEP_WORDS[step])
const previous = $derived(previousStep(step))
</script>

<!-- The split first run (design A): the picture is the sticky left half from 1024px, and a strip below it. -->
<div class="min-h-dvh lg:grid lg:grid-cols-2">
	<aside class="hidden border-r border-border bg-card lg:sticky lg:top-0 lg:block lg:h-dvh">
		<div class="grid h-full place-items-center p-8">
			<p class="text-sm text-muted-foreground">{words.label}</p>
		</div>
	</aside>
	<div class="flex min-w-0 flex-col">
		<div
			class="sticky top-0 z-10 flex h-[120px] items-center border-b border-border bg-background px-4 sm:h-[200px] lg:hidden"
		>
			<p class="text-sm font-medium">{words.label} · {stepNumber(step)} of {START_STEPS.length}</p>
		</div>
		<div class="flex flex-1 flex-col gap-8 px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
			<StepBar {step} {done} />
			<header>
				<h1 class="text-3xl font-semibold tracking-tight">{words.heading}</h1>
			</header>
			{#if !editable}<SavingOff />{/if}
			<div class="mt-auto flex flex-wrap items-center gap-x-6 gap-y-3 pt-8">
				{#if previous !== null}
					<SiteLink
						href={stepPath(previous)}
						class="text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
						>{W.back}</SiteLink
					>
				{/if}
				<SiteLink href={forwardPath(step)} class="{PRIMARY} inline-block">{words.nextLabel}</SiteLink
				>
			</div>
		</div>
	</div>
</div>
