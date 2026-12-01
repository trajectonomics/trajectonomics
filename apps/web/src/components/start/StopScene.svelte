<script lang="ts">
import type { StopTimeline as Timeline } from "../../lib/view/start/stop-timeline"
import StopTimeline from "./StopTimeline.svelte"

interface Props {
	/** The lanes, the stop line and the CLI's marks. */
	timeline: Timeline
	/** Whether this scene adds its own padding, which a page that already pads its band turns off. */
	padded?: boolean
}

let { timeline, padded = true }: Props = $props()
</script>

<!-- The Stop picture, drawn on a step's left half and on Your life: the timeline, its sentence and its words. -->
<div class="flex h-full flex-col justify-center gap-3 {padded ? 'p-6' : ''}">
	<StopTimeline {timeline} />
	{#if timeline.sentence !== null}
		<p class="text-sm text-muted-foreground">{timeline.sentence}</p>
	{/if}
	<ul class="sr-only">
		{#each timeline.summary as line, index (index)}<li>{line}</li>{/each}
	</ul>
</div>
