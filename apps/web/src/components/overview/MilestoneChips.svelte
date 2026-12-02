<script lang="ts">
import { setViewingDate, type ViewingDraft } from "../../client/viewing-date.svelte.js"
import type { Jump } from "../../lib/view/milestones/jumps"
import type { ViewingRange } from "../../lib/view/viewing-date/range"

interface Props {
	jumps: readonly Jump[]
	month: string
	range: ViewingRange
	draft: ViewingDraft
}

let { jumps, month, range, draft }: Props = $props()

/** A chip sets the address directly; any month the marker was showing is dropped first (ADR 0033). */
function pick(jump: Jump): void {
	draft.cancel()
	void setViewingDate(jump.month, range)
}
</script>

<!-- The chart's Milestone dots and its flags in text, which a phone shows below it (web AGENTS.md rule 8). -->
<ul aria-label="Dates on the chart" data-milestone-chips class="mt-2 flex flex-wrap gap-2">
	{#each jumps as jump (jump.id)}
		<li class="min-w-0 max-w-full">
			<button
				type="button"
				aria-label={`${jump.label}, ${jump.monthText}`}
				aria-current={month === jump.month ? "date" : undefined}
				onclick={() => pick(jump)}
				class="max-w-full wrap-anywhere rounded-full border border-border bg-transparent px-2.5 py-1 text-xs print:inline-block! text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-[current=date]:border-primary aria-[current=date]:bg-secondary"
			>
				{#if jump.unnamed}<code>{jump.label}</code>{:else}{jump.label}{/if} · {jump.monthText}
			</button>
		</li>
	{/each}
</ul>
