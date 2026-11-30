<script lang="ts">
import { START_STEP_WORDS, START_STEPS, type StartStep, stepPath } from "../../lib/view/start/steps"
import SiteLink from "../ui/SiteLink.svelte"

interface Props {
	/** The step showing now, which is marked current. */
	step: StartStep
	/** The steps already done, which the bar links. */
	done: readonly StartStep[]
}

let { step, done }: Props = $props()
</script>

<nav aria-label="Steps">
	<ol class="flex flex-wrap gap-x-4 gap-y-1 text-sm">
		{#each START_STEPS as one (one)}
			<li
				aria-current={one === step ? "step" : undefined}
				class={one === step ? "font-semibold text-foreground" : "text-muted-foreground"}
			>
				{#if done.includes(one) && one !== step}
					<SiteLink
						href={stepPath(one)}
						class="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
						>{START_STEP_WORDS[one].label}</SiteLink
					>
				{:else}
					{START_STEP_WORDS[one].label}
				{/if}
			</li>
		{/each}
	</ol>
</nav>
