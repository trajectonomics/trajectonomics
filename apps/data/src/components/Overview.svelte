<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { FilterState } from "../client/filter-state.svelte"
import { OverviewState } from "../client/overview.svelte"
import { cacheRateRows } from "../lib/cache-rate"
import { daysFromCollection } from "../lib/collecting"
import { barCountText } from "../lib/filter-summary"
import { withoutFreeModels } from "../lib/free-models"
import { highConfidenceSelection } from "../lib/model-confidence"
import { modelOptionGroups } from "../lib/model-options"
import {
	activeModelPreset,
	knownModelSelection,
	menuModels,
	resolvedModels,
} from "../lib/model-selection"
import { planBars } from "../lib/plan-bars"
import { isSelected, knownSelection, planVisible } from "../lib/plan-selection"
import { planTotals } from "../lib/plan-totals"
import { readAsOf } from "../lib/query"
import { selectorOptions } from "../lib/selector-options"
import { DATA_PATH, METHOD_PATH, SOURCE_URL } from "../lib/site"
import { tierBars } from "../lib/tier-variants"
import { cachePoints, valuePoints } from "../lib/value-points"
import { weeklyFigures } from "../lib/weekly"
import FilterBar from "./FilterBar.svelte"
import FreshnessLine from "./FreshnessLine.svelte"
import InfoTip from "./InfoTip.svelte"
import PlanSection from "./PlanSection.svelte"
import SectionNav from "./SectionNav.svelte"
import TokensSection from "./TokensSection.svelte"
import ValueSection from "./ValueSection.svelte"

/** The collector's sign-in and hourly-timer steps, in the monorepo that holds this site. */
const COLLECTOR_README_URL = `${SOURCE_URL}/blob/main/apps/data/collector/README.md`

const overview = new OverviewState()
const filters = new FilterState(typeof window === "undefined" ? "" : window.location.search)

$effect(() => {
	void overview.load(readAsOf(window.location.search), filters.free)
})

const days = $derived(overview.days)
const usageRows = $derived(
	filters.free ? (overview.usage?.rows ?? []) : withoutFreeModels(overview.usage?.rows ?? []),
)
// Limits, Value and the model filter never see free-model rows, tick on or off: their figures
// answer to the peaks API, which excludes free routes. Only the usage totals and cache rows do.
const paidRows = $derived(withoutFreeModels(overview.usage?.rows ?? []))
// Each bar's mix comes from its own window: the last seven of the thirty shown days for the week.
const weekFrom = $derived(days === null ? "" : (days.days.at(-7) ?? days.from))
const weekRows = $derived(
	days === null ? paidRows : paidRows.filter((row) => row.day >= weekFrom && row.day <= days.to),
)
const monthRows = $derived(
	days === null ? paidRows : paidRows.filter((row) => row.day >= days.from && row.day <= days.to),
)
const peaks = $derived(overview.peaks?.plans ?? [])
const totals = $derived(
	overview.usage === null || days === null ? [] : planTotals(paidRows, days.to),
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
					{ day: days.to, planSince: overview.health?.planSince ?? {}, window: "sevenDays" },
					paidRows,
				),
				"sevenDays",
				weekRows,
			),
)
const monthBars = $derived(
	days === null
		? []
		: tierBars(
				planBars(
					peaks,
					{ day: days.to, planSince: overview.health?.planSince ?? {}, window: "thirtyDays" },
					paidRows,
				),
				"thirtyDays",
				monthRows,
			),
)
const week = $derived(weeklyFigures(weekBars, monthBars))
const selectorGroups = $derived(selectorOptions(weekBars))
const shown = $derived(knownSelection(filters.plans, selectorGroups))
const modelIds = $derived(menuModels(paidRows, peaks))
const modelChoice = $derived(knownModelSelection(filters.models, modelIds))
const shownModels = $derived(resolvedModels(modelChoice, paidRows, peaks))
const modelPreset = $derived(activeModelPreset(modelChoice, paidRows, peaks))
const confidentModels = $derived(highConfidenceSelection(modelIds, peaks))

const modelGroups = $derived(modelOptionGroups(paidRows, selectorGroups, peaks))
const visibleWeek = $derived(week.filter((figure) => isSelected(shown, figure.key)))
const valueDots = $derived(valuePoints(visibleWeek, paidRows))
// The Cache and Tokens sections answer to the Plans filter only: the Models filter lists solo-bar
// models for Limits, and feeding it here silently dropped models with no bar from the totals.
const visibleTotals = $derived(
	days === null
		? []
		: planTotals(usageRows, days.to).filter((total) => planVisible(shown, total.plan)),
)
const cacheRows = $derived(cacheRateRows(visibleTotals, usageRows))
const cacheDots = $derived(cachePoints(valueDots, cacheRows))
</script>

<section class="overview" aria-labelledby="overview-title">
	<header class="masthead">
		<div class="masthead-badge-row">
			<h1 id="overview-title" class="measured-badge">Measured by Trajectonomics</h1>
			<InfoTip label="About this data">
				<p>
					Every number here comes from my real coding sessions across these subscriptions.
					Limits defaults to what you can get using <strong>one model alone</strong>; switch to
					<strong>My real mix</strong> to see my actual mixed-model quota.
				</p>
			</InfoTip>
		</div>
		<p>
			My real daily usage, not a lab benchmark — one person, totals only leaving the machine.
		</p>
		<p>
			The collector sends totals only — a hashed machine label, plan, model, UTC bucket and numbers. <a
				href={COLLECTOR_README_URL}>See the sign-in and hourly timer steps</a
			> to add your own numbers.
		</p>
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
			<p>
				No data yet{#if days !== null} for {days.from} to {days.to}{/if}{#if overview.requestedAsOf !== null}
					· as of {overview.requestedAsOf}{/if}. <a href={DATA_PATH}>Live view</a> · <a
					href={METHOD_PATH}>Method</a
				>
			</p>
			<button class="retry-button" type="button" onclick={() => void overview.load()}>Retry</button>
		</div>
	{:else if days !== null}
		<div class="data-shell">
			<SectionNav />
			<div class="data-column">
				{#if selectorGroups.length > 0}
					<FilterBar
						groups={selectorGroups}
						modelGroups={modelGroups}
						modelIds={[...modelIds]}
						selection={shown}
						modelSelection={shownModels}
						{modelPreset}
						{confidentModels}
						showFree={filters.free}
						onfree={(free) => filters.setFree(free)}
						count={barCountText(filters.barCount.visible, filters.barCount.total)}
						onplans={filters.setPlans}
						onmodels={filters.setModels}
					/>
				{/if}
				<PlanSection
					plans={peaks}
					ranked={totals}
					day={days.to}
					planSince={overview.health?.planSince ?? {}}
					selection={shown}
					modelSelection={shownModels}
					rows={paidRows}
					weekRows={weekRows}
					monthRows={monthRows}
					onbarcount={filters.setBarCount}
				/>
				<ValueSection week={visibleWeek} rows={paidRows} />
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
