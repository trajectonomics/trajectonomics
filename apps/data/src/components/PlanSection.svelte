<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { type ModelSelection, modelVisible } from "../lib/model-selection"
import { type PlanUnit, planBars } from "../lib/plan-bars"
import { barSelectionKey } from "../lib/plan-key"
import { barsForView, type LimitsView, missingModelPlans } from "../lib/plan-model-bars"
import { isSelected, type Selection } from "../lib/plan-selection"
import { METHOD_PATH } from "../lib/site"
import { planTakeaway } from "../lib/takeaways"
import { tierBars } from "../lib/tier-variants"
import type { PeakWindowKey, PlanPeak, UsageRow } from "../lib/types"
import DataSection from "./DataSection.svelte"
import PlanBars from "./PlanBars.svelte"
import PlanPeaks from "./PlanPeaks.svelte"

let {
	plans,
	ranked,
	day,
	planSince,
	selection,
	modelSelection,
	rows,
	onbarcount,
	onshowall,
}: {
	plans: PlanPeak[]
	ranked: { plan: string; cacheRead?: number | null }[]
	day: string
	planSince: Record<string, string>
	selection: Selection
	modelSelection: ModelSelection
	rows: UsageRow[]
	onbarcount: (count: { visible: number; total: number }) => void
	onshowall: () => void
} = $props()

let view = $state<LimitsView>("model")
let selected = $state<PeakWindowKey>("sevenDays")
let unit = $state<PlanUnit>("processed")
const allBars = $derived(
	tierBars(planBars(plans, { day, planSince, window: selected, unit }, rows), selected, rows),
)
const allDrawn = $derived(barsForView(allBars, view))
/** With no plan chosen, By model starts on the tiers we measured; every other view shows all. */
const drawn = $derived(
	allDrawn.filter((bar) => selection !== null || view !== "model" || bar.scaledFrom === null),
)
const bars = $derived(
	drawn.filter(
		(bar) => isSelected(selection, barSelectionKey(bar)) && modelVisible(modelSelection, bar),
	),
)
const hiddenTiers = $derived(
	selection === null && view === "model"
		? allDrawn.filter((bar) => bar.scaledFrom !== null && modelVisible(modelSelection, bar)).length
		: 0,
)
const missingPlans = $derived(
	view === "model"
		? missingModelPlans(
				allBars.filter((bar) => isSelected(selection, barSelectionKey(bar))),
				bars,
			)
		: [],
)
const takeaway = $derived(planTakeaway(bars, selected, unit))

$effect(() => {
	onbarcount({ visible: bars.length, total: drawn.length })
})
</script>

<DataSection
	id="plans"
	title="Limits"
	href={`${METHOD_PATH}#plans`}
	direction="Higher is better."
	{takeaway}
>
	{#snippet chart()}
		<PlanBars
			{bars}
			{view}
			{selected}
			{unit}
			{missingPlans}
			{hiddenTiers}
			{onshowall}
			onView={(next) => (view = next)}
			onWindow={(key) => (selected = key)}
			onUnit={(key) => (unit = key)}
		/>
		{#if plans.length > 0}
			<details class="table-details">
				<summary>Show the table</summary>
				<PlanPeaks {plans} {ranked} {day} {planSince} heading={false} />
			</details>
		{/if}
	{/snippet}
	{#snippet notes()}
		<p>
			<strong>By model</strong> answers “if I use only one model on this plan, how much can I get?”
			Solid bars are directly measured from meter intervals where that model was at least 90% of
			the use. Checkered bars scale from a measured tier by the vendor's stated multiplier.
		</p>
		<p>
			<strong>My real mix</strong> shows each plan's raw mixed-model quota from my actual daily
			coding sessions, with the model split listed under each bar. A hatched bar is the most we
			used once the window was full (a lower bound, not the limit). An estimate is rough until it
			has 3 points of meter over at least 24 hours.
		</p>
		<p>
			Every figure starts from usage we measured. With cache counts cache reads in full; API $
			prices every token at its model's list price, so cache reads count at their real weight.
			The table under Details picks a tier per plan, and the reasoning is in
			<a href={`${METHOD_PATH}#plans`}>Limits</a>.
		</p>
	{/snippet}
</DataSection>
