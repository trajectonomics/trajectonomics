<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { OverviewState } from "../client/overview.svelte"
import { cacheRateRows } from "../lib/cache-rate"
import { daysFromCollection } from "../lib/collecting"
import { planBars } from "../lib/plan-bars"
import {
	isSelected,
	knownSelection,
	planVisible,
	type Selection,
	selectionFromSearch,
	selectionToSearch,
} from "../lib/plan-selection"
import { planTotals } from "../lib/plan-totals"
import { readAsOf } from "../lib/query"
import { selectorOptions } from "../lib/selector-options"
import { DATA_PATH } from "../lib/site"
import { tierBars } from "../lib/tier-variants"
import { cachePoints, valuePoints } from "../lib/value-points"
import { weeklyFigures } from "../lib/weekly"
import FreshnessLine from "./FreshnessLine.svelte"
import PlanSection from "./PlanSection.svelte"
import PlanSelector from "./PlanSelector.svelte"
import SectionNav from "./SectionNav.svelte"
import TokensSection from "./TokensSection.svelte"
import ValueSection from "./ValueSection.svelte"

const overview = new OverviewState()
const initialSearch = typeof window === "undefined" ? "" : window.location.search
let selection = $state<Selection>(selectionFromSearch(initialSearch))

$effect(() => {
	void overview.load(readAsOf(window.location.search))
})

const days = $derived(overview.days)
const usageRows = $derived(overview.usage?.rows ?? [])
const peaks = $derived(overview.peaks?.plans ?? [])
const totals = $derived(
	overview.usage === null || days === null ? [] : planTotals(usageRows, days.to),
)
const chartDays = $derived(
	days === null ? [] : daysFromCollection(overview.health?.collectingSince, days.days),
)
const chartFrom = $derived(chartDays[0] ?? days?.from ?? "")
const weekBars = $derived(
	days === null
		? []
		: tierBars(
				planBars(
					peaks,
					{
						day: days.to,
						planSince: overview.health?.planSince ?? {},
						window: "sevenDays",
					},
					usageRows,
				),
				"sevenDays",
				usageRows,
			),
)
const monthBars = $derived(
	days === null
		? []
		: tierBars(
				planBars(
					peaks,
					{
						day: days.to,
						planSince: overview.health?.planSince ?? {},
						window: "thirtyDays",
					},
					usageRows,
				),
				"thirtyDays",
				usageRows,
			),
)
const week = $derived(weeklyFigures(weekBars, monthBars))
const selectorGroups = $derived(selectorOptions(weekBars))
const shown = $derived(knownSelection(selection, selectorGroups))
const visibleWeek = $derived(week.filter((figure) => isSelected(shown, figure.key)))
const valueDots = $derived(valuePoints(visibleWeek, usageRows))
const visibleTotals = $derived(totals.filter((total) => planVisible(shown, total.plan)))
const cacheRows = $derived(cacheRateRows(visibleTotals, usageRows))
const cacheDots = $derived(cachePoints(valueDots, cacheRows))

function changeSelection(next: Selection): void {
	selection = next
	const search = selectionToSearch(window.location.search, next)
	window.history.replaceState(
		null,
		"",
		`${window.location.pathname}${search}${window.location.hash}`,
	)
}
</script>

<section class="overview" aria-labelledby="overview-title">
	<header class="masthead">
		<p class="meta-label">Measured by us</p>
		<h1 id="overview-title" class="masthead-title">Trajectonomics Data</h1>
	</header>

	<FreshnessLine
		health={overview.health}
		day={days?.to ?? null}
		requestedAsOf={overview.requestedAsOf}
		methodVersion={overview.usage?.methodVersion ?? null}
		liveHref={DATA_PATH}
	/>

	{#if overview.status === "loading"}
		<div class="state-panel" role="status">
			<p>Loading data…</p>
		</div>
	{:else if overview.status === "error"}
		<div class="state-panel" role="alert">
			<p>Could not load the data</p>
			<button class="retry-button" type="button" onclick={() => void overview.load()}>Retry</button>
		</div>
	{:else if overview.usage !== null && overview.usage.rows.length === 0}
		<div class="state-panel">
			<p>No data yet</p>
			<button class="retry-button" type="button" onclick={() => void overview.load()}>Retry</button>
		</div>
	{:else if days !== null}
		<div class="data-shell">
			<SectionNav />
			<div class="data-column">
				{#if selectorGroups.length > 0}
					<PlanSelector options={selectorGroups} selection={shown} onchange={changeSelection} />
				{/if}
				<PlanSection
					plans={peaks}
					ranked={totals}
					day={days.to}
					planSince={overview.health?.planSince ?? {}}
					selection={shown}
					rows={usageRows}
				/>
				<ValueSection week={visibleWeek} rows={usageRows} />
				<TokensSection
					totals={visibleTotals}
					{cacheRows}
					{cacheDots}
					from={chartFrom}
					to={days.to}
				/>
			</div>
		</div>
	{/if}
</section>
