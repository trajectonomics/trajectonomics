<script lang="ts">
import { START_WORDS as W } from "../../lib/view/start/words"
import { WORK_CHOICES, type Work } from "../../lib/view/start/work"
import { LABEL } from "../guided/styles"

interface Props {
	/** The person's block id, which names the group. */
	id: string
	/** The job the person states, or undefined for none. */
	work: Work | undefined
	/** Whether the form may write; the hosted Demo draws every control read-only. */
	editable: boolean
	onWork: (work: Work) => void
}

let { id, work, editable, onWork }: Props = $props()
const CHIP =
	"rounded-md border px-3 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"

function chipClass(selected: boolean): string {
	return `${CHIP} ${selected ? "border-primary font-medium text-primary" : "border-border text-muted-foreground hover:text-foreground"}`
}
</script>

<!-- The closed job list, one chip each: the person's answer is the pressed one. -->
<div class="space-y-1.5">
	<p id="{id}-work" class={LABEL}>{id.endsWith("me") ? W.yourWork : W.theirWork}</p>
	<div class="flex flex-wrap gap-2" role="group" aria-labelledby="{id}-work">
		{#each WORK_CHOICES as choice (choice.value)}
			<button
				type="button"
				disabled={!editable}
				aria-pressed={work === choice.value}
				class={chipClass(work === choice.value)}
				onclick={() => onWork(choice.value)}
			>
				{choice.label}
			</button>
		{/each}
	</div>
</div>
