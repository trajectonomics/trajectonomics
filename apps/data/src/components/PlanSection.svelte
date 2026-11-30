<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.

import { limitsFromSearch, limitsToSearch } from "../lib/limits-url"
import { type ModelSelection, modelVisible } from "../lib/model-selection"
import { type PlanUnit, planBars } from "../lib/plan-bars"
import { barSelectionKey } from "../lib/plan-key"
import {
	barsForView,
	defaultTierBars,
	type LimitsView,
	missingModelPlans,
} from "../lib/plan-model-bars"
import { isSelected, type Selection } from "../lib/plan-selection"
import { METHOD_PATH } from "../lib/site"
import { planTakeaway } from "../lib/takeaways"
import { tierBars } from "../lib/tier-variants"
import type { PeakWindowKey, PlanPeak, UsageRow } from "../lib/types"
import ChartShare from "./ChartShare.svelte"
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

const initial = typeof window === "undefined" ? null : limitsFromSearch(window.location.search)
let view = $state<LimitsView>(initial?.view ?? "model")
let selected = $state<PeakWindowKey>(initial?.window ?? "sevenDays")
let unit = $state<PlanUnit>(initial?.unit ?? "processed")
const allBars = $derived(
	tierBars(planBars(plans, { day, planSince, window: selected, unit }, rows), selected, rows),
)
const allDrawn = $derived(barsForView(allBars, view))
const tierBarsInView = $derived(defaultTierBars(allDrawn, selection, view, modelSelection))
const drawn = $derived(tierBarsInView.drawn)
const hiddenTiers = $derived(tierBarsInView.hidden)
const bars = $derived(
	drawn.filter(
		(bar) => isSelected(selection, barSelectionKey(bar)) && modelVisible(modelSelection, bar),
	),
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
	if (typeof window === "undefined") return
	const search = limitsToSearch(window.location.search, { view, window: selected, unit })
	const current = `${window.location.pathname}${window.location.search}${window.location.hash}`
	const next = `${window.location.pathname}${search}${window.location.hash}`
	if (next !== current) window.history.replaceState(null, "", next)
})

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
		<ChartShare
			{bars}
			{view}
			window={selected}
			{unit}
			{day}
			{takeaway}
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
