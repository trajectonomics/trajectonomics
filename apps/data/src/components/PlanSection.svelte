<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { type ModelSelection, modelVisible } from "../lib/model-selection"
import { type PlanUnit, planBars } from "../lib/plan-bars"
import { barSelectionKey } from "../lib/plan-key"
import { drawnBars } from "../lib/plan-model-bars"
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
}: {
	plans: PlanPeak[]
	ranked: { plan: string; cacheRead?: number | null }[]
	day: string
	planSince: Record<string, string>
	selection: Selection
	modelSelection: ModelSelection
	rows: UsageRow[]
	onbarcount: (count: { visible: number; total: number }) => void
} = $props()

let selected = $state<PeakWindowKey>("sevenDays")
let unit = $state<PlanUnit>("processed")
const drawn = $derived(
	drawnBars(
		tierBars(planBars(plans, { day, planSince, window: selected, unit }, rows), selected, rows),
	),
)
const bars = $derived(
	drawn.filter(
		(bar) => isSelected(selection, barSelectionKey(bar)) && modelVisible(modelSelection, bar),
	),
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
		<PlanBars {bars} {selected} {unit} onWindow={(key) => (selected = key)} onUnit={(key) => (unit = key)} />
		{#if plans.length > 0}
			<details class="table-details">
				<summary>Show the table</summary>
				<PlanPeaks {plans} {ranked} {day} {planSince} heading={false} />
			</details>
		{/if}
	{/snippet}
	{#snippet notes()}
		<p>
			A bar is the plan's estimated 100% from its own usage meter when it has one: tokens used ÷
			points the meter moved × 100. A hatched bar is the most we used once the window was full,
			a lower bound and not the plan's limit. A stub still filling shows the days seen. With
			cache counts cache reads in full; API $ prices every token at its model's list price, so
			cache reads count at their real weight. An estimate is rough until it has 3 points of
			meter over at least 24 hours. Every figure starts from usage we measured.
		</p>
		<p>
			A model gets its own bar when at least one meter window was at least 90% that model.
			Otherwise the bar is the plan's mix, and the line under it names the models behind it.
		</p>
		<p>
			Bars show every tier whose vendor states a multiplier for the window, scaled from a tier
			we measured; a scaled figure is a lower bound. Plans without a catalogue show only the
			tier we run. The table under Details picks a tier per plan, and the reasoning is in
			<a href={`${METHOD_PATH}#plans`}>Limits</a>.
		</p>
	{/snippet}
</DataSection>
