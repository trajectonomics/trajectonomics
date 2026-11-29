<script lang="ts">
import type { PathPoint } from "../../lib/chart/path"
import { flagPath } from "../../lib/view/overview/focus-chart"
import type { StopWords } from "../../lib/view/overview/focus-stop-words"

interface Props {
	/** The stop point on the line, where the pennant's pole stands. */
	stop: PathPoint
	/** The words beside it, and whether the big label already says them. */
	words: StopWords
	/** A reachable plan's flag is in the accent; a run-out's is in the foreground. */
	reachable: boolean
}

/** The stop's pennant and its words, drawn in the chart's SVG. */
let { stop, words, reachable }: Props = $props()
</script>

<g aria-hidden="true" data-focus-stop-flag>
	<path
		d={flagPath(stop)}
		data-focus-stop-pennant
		class={reachable ? "fill-accent print:fill-foreground" : "fill-foreground"}
	/>
	{#if !words.hidden}
		<text
			x={words.x}
			y={words.y}
			text-anchor={words.anchor}
			data-focus-stop
			class="fill-foreground stroke-background text-[13px] font-semibold [paint-order:stroke] stroke-[3px] print:stroke-background">{words.text}</text
		>
	{/if}
</g>
