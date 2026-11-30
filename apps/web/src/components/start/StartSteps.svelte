<script lang="ts">
import { START_WORDS as W } from "../../lib/view/start/words"
import { cx } from "../ui/cx"

/** The three steps of the start screens. */
const STEPS = ["accounts", "plan", "done"] as const
type StartStep = (typeof STEPS)[number]

interface Props {
	/** The step showing now, which is marked current. */
	current: StartStep
}

let { current }: Props = $props()
const LABELS: Readonly<Record<StartStep, string>> = {
	accounts: W.stepAccounts,
	plan: W.stepPlan,
	done: W.stepDone,
}
const DOT: Readonly<Record<"done" | "current" | "upcoming", string>> = {
	done: "bg-accent",
	current: "bg-background ring-2 ring-accent",
	upcoming: "bg-muted",
}

/** The dot's fill and ring for its place against the step showing now. */
function dotOf(index: number): string {
	const at = STEPS.indexOf(current)
	return DOT[index < at ? "done" : index === at ? "current" : "upcoming"]
}
</script>

<nav aria-label="Steps">
	<div class="mb-2 flex items-center gap-1.5" aria-hidden="true">
		{#each STEPS as one, index (one)}
			<span class={cx("size-2.5 rounded-full", dotOf(index))}></span>
		{/each}
	</div>
	<ol class="flex flex-wrap gap-x-4 gap-y-1 text-sm">
		{#each STEPS as one, index (one)}
			<li
				aria-current={current === one ? "step" : undefined}
				class={current === one ? "font-semibold text-foreground" : "text-muted-foreground"}
			>
				{index + 1}. {LABELS[one]}
			</li>
		{/each}
	</ol>
</nav>
