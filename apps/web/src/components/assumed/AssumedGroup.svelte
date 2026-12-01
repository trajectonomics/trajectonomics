<script lang="ts">
import type { AssumedGroup, AssumedKeeper } from "../../lib/view/assumed/types"
import AssumedLine from "./AssumedLine.svelte"
import AssumedWords from "./AssumedWords.svelte"

interface Props {
	group: AssumedGroup
	/** This step's place in the plan's ordered list. */
	step: number
	keeper: AssumedKeeper | null
}

let { group, step, keeper }: Props = $props()
const id = $derived(`assumed-${group.key}`)
const only = $derived(group.lines.length === 1 ? group.lines[0] : undefined)
const BUTTON_LINK =
	"inline-flex items-center rounded-md border border-border bg-transparent px-3 py-1.5 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
</script>

<!-- One step: what to change and why, then the items behind a drawer when the step holds more than one. -->
<li aria-labelledby={id} class="rounded-lg border border-border p-4">
	<div class="flex items-start gap-3">
		<span
			aria-hidden="true"
			class="flex size-6 shrink-0 items-center justify-center rounded-full bg-info-soft text-xs font-semibold tabular-nums text-info"
			>{step}</span
		>
		<div class="min-w-0 flex-1 space-y-1">
			<h3 {id} class="text-sm font-medium wrap-anywhere">
				<AssumedWords subject={group.sentence.subject} text={group.sentence.text} />
			</h3>
			<p class="text-sm text-muted-foreground">{group.sentence.why}</p>
		</div>
	</div>
	{#if group.link}
		<div class="mt-3">
			<a href={group.link.href} aria-describedby={id} class={BUTTON_LINK}>Do this step →</a>
		</div>
	{/if}
	{#if only}
		<ul class="mt-3 space-y-1 text-sm text-muted-foreground">
			<AssumedLine line={only} {keeper} />
		</ul>
	{:else}
		<details class="mt-3 text-sm">
			<summary
				class="cursor-pointer text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
				>Show the {group.lines.length} items</summary
			>
			<ul class="mt-2 space-y-1 text-muted-foreground">
				{#each group.lines as line (line.key)}
					<AssumedLine {line} {keeper} />
				{/each}
			</ul>
		</details>
	{/if}
</li>
