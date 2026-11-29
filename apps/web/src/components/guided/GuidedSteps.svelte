<script lang="ts">
import {
	STEP_LABELS,
	STEPS,
	type Step,
	type StepDotState,
	stepDotState,
} from "../../lib/view/guided/steps"
import { cx } from "../ui/cx"

interface Props {
	/** The step showing now, which is marked current. */
	step: Step
}

let { step }: Props = $props()

/** The dot's fill and ring for its state: answered, showing now, or still to come. */
const DOT: Readonly<Record<StepDotState, string>> = {
	done: "bg-accent",
	current: "bg-background ring-2 ring-accent",
	upcoming: "bg-muted",
}
</script>

<nav aria-label="Steps">
	<div class="mb-2 flex items-center gap-1.5" aria-hidden="true">
		{#each STEPS as one, index (one)}
			<span data-step-dot={stepDotState(index, step)} class={cx("size-2.5 rounded-full", DOT[stepDotState(index, step)])}></span>
		{/each}
	</div>
	<ol class="flex flex-wrap gap-x-4 gap-y-1 text-sm">
		{#each STEPS as one, index (one)}
			<li aria-current={step === one ? "step" : undefined}
				class={step === one ? "font-semibold text-foreground" : "text-muted-foreground"}>
				{index + 1}. {STEP_LABELS[one]}
			</li>
		{/each}
	</ol>
</nav>
