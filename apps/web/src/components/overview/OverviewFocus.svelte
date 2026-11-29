<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import type { ViewingDraft } from "../../client/viewing-date.svelte.js"
import type { ProjectionRun } from "../../lib/contract"
import type { PersonNames } from "../../lib/view/item-names"
import type { Jump } from "../../lib/view/milestones/jumps"
import type { FocusView } from "../../lib/view/overview/focus"
import type { FocusLine } from "../../lib/view/overview/focus-chart-axis"
import { shortfallSentence } from "../../lib/view/overview/focus-words"
import type { HeroWarning } from "../../lib/view/overview/hero"
import type { ViewingRange } from "../../lib/view/viewing-date/range"
import type { NetWorthAt } from "../../lib/view/viewing-date/rows"
import ChanceGrid from "./ChanceGrid.svelte"
import FocusButtons from "./FocusButtons.svelte"
import FocusChart from "./FocusChart.svelte"

interface Props {
	focus: FocusView
	/** The chart's line: the history and the As-of, then the plan's months. */
	line: FocusLine
	run: ProjectionRun | null
	people: PersonNames
	/** The CLI's notes worth checking, from the FI read of the plan the answer belongs to. */
	warnings: readonly HeroWarning[]
	warningsLabel: string | null
	/** The viewing marker's month, draft and row; absent while a What-if lens owns the line. */
	marker?:
		| {
				month: string
				range: ViewingRange
				draft: ViewingDraft
				at: NetWorthAt
				jumps: readonly Jump[]
		  }
		| null
		| undefined
}

/** The one answer Home opens on: a chart with the answer written on it, then its action when it has one and the counts behind it. */
let { focus, line, run, people, warnings, warningsLabel, marker = null }: Props = $props()
const shortfall = $derived(
	focus.unmet === null
		? ""
		: ` ${shortfallSentence(focus.unmet, focus.currency ?? "", preferences.hidden)}`,
)
</script>

<section data-focus-section aria-labelledby="overview-focus-answer" class="border-b border-border pb-6">
	<h2 data-focus-heading id="overview-focus-answer" class="sr-only">{focus.sentence}{shortfall}</h2>
	<FocusChart {focus} {line} {run} {people} {marker} />
	<div class="mt-2 flex flex-wrap items-center gap-x-5 gap-y-3">
		{#if focus.counts}
			<ChanceGrid counts={focus.counts} />
		{/if}
		{#if focus.button !== null || warnings.length > 0}
			<FocusButtons button={focus.button} {warnings} {warningsLabel} />
		{/if}
	</div>
</section>
