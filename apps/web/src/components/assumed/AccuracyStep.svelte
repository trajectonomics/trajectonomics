<script lang="ts">
import type { AccuracyStep } from "../../lib/view/assumed/checklist"
import SiteLink from "../ui/SiteLink.svelte"
import StateIcon from "../ui/StateIcon.svelte"

interface Props {
	step: AccuracyStep
}

let { step }: Props = $props()

const link =
	"min-w-0 rounded-sm text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
</script>

<!-- One step of the card: a tick and muted words when done, an empty circle and its own link when not. -->
<li class="flex min-w-0 items-start gap-2 text-sm leading-5">
	{#if step.done}
		<StateIcon state="ok" />
		<span class="min-w-0 text-muted-foreground"><span class="sr-only">{"Done: "}</span>{step.label}</span>
	{:else}
		<svg
			aria-hidden="true"
			viewBox="0 0 20 20"
			fill="none"
			stroke-width="1.5"
			class="size-5 shrink-0 stroke-muted-foreground"
		>
			<circle cx="10" cy="10" r="7" />
		</svg>
		<SiteLink href={step.href ?? ""} class={link}><span class="sr-only">{"To do: "}</span>{step.label} →</SiteLink>
	{/if}
</li>
