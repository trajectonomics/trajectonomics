<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import {
	type FilterGroup,
	modelsFilterLabel,
	plansFilterLabel,
	tiersFilterLabel,
	toggleKey,
	toggleModelKey,
} from "../lib/filter-summary"
import { ALL_MODELS, type ModelChoice, type ModelSelection } from "../lib/model-selection"
import {
	ALL,
	activePreset,
	allSelectorKeys,
	isSelected,
	type PresetName,
	type Selection,
} from "../lib/plan-selection"
import type { SelectorGroup } from "../lib/selector-options"
import FilterGroups from "./FilterGroups.svelte"
import FilterMenu from "./FilterMenu.svelte"

let {
	groups,
	modelGroups,
	modelIds,
	selection,
	modelSelection,
	modelPreset,
	confidentModels,
	showFree,
	count,
	onplans,
	onmodels,
	onfree,
}: {
	groups: SelectorGroup[]
	modelGroups: FilterGroup[]
	/** Every pooled model key in the usage rows, once each, including any no menu group lists. */
	modelIds: readonly string[]
	selection: Selection
	/** The resolved model filter the chart uses: the pooled keys to show, or null for every model. */
	modelSelection: ModelSelection
	modelPreset: PresetName | null
	/** The pooled keys with a high-confidence estimate, for the Models menu's preset. */
	confidentModels: ReadonlySet<string>
	count: string
	onplans: (selection: Selection) => void
	onmodels: (selection: ModelChoice) => void
	/** Whether free-route models are included; the tick reloads the usage read. */
	showFree: boolean
	onfree: (free: boolean) => void
} = $props()

const preset = $derived(activePreset(selection, groups))
const allKeys = $derived(allSelectorKeys(groups))
const allModelIds = $derived([...modelIds])
const planGroups = $derived<FilterGroup[]>(
	groups.map((group) => ({
		plan: group.plan,
		planName: group.planName,
		options: [{ key: group.plan, label: "All tiers" }],
	})),
)
const tierGroups = $derived<FilterGroup[]>(
	groups.map((group) => ({
		plan: group.plan,
		planName: group.planName,
		options: group.options.map((option) => ({
			key: option.key,
			label: option.tier ?? "All tiers",
			est: option.scaled,
		})),
	})),
)
const planLabel = $derived(plansFilterLabel(selection, groups, preset))
const tierLabel = $derived(tiersFilterLabel(selection, allKeys.length, preset))
const modelLabel = $derived(modelsFilterLabel(modelSelection, allModelIds.length, modelPreset))
const planNames = $derived(groups.map((group) => group.planName))
const tierNames = $derived(
	groups.flatMap((group) => [
		group.planName,
		...group.options.map((option) => option.tier ?? "All tiers"),
	]),
)
const modelNames = $derived(
	modelGroups.flatMap((group) => [group.planName, ...group.options.map((option) => option.label)]),
)

function keysOf(plan: string): string[] {
	return groups.find((group) => group.plan === plan)?.options.map((option) => option.key) ?? []
}

/**
 * Adds or removes one key from the Tiers or Models menu. The Default (null) and All presets select
 * every key, so a toggle from either starts from every key; the Plans menu does the same for a
 * whole plan in `togglePlan`.
 */
function tierChecked(key: string): boolean {
	return isSelected(selection, key)
}

function togglePlan(plan: string): void {
	const keys = keysOf(plan)
	const next = new Set(selection === null || selection === ALL ? allKeys : selection)
	// A plan showing any tier is checked, so a click on it hides the whole plan.
	const anyOn = keys.some(tierChecked)
	for (const key of keys) {
		if (anyOn) next.delete(key)
		else next.add(key)
	}
	onplans(next)
}
</script>

<div class="filter-bar" role="group" aria-label="Filter the data">
	<FilterMenu
		label="Plans"
		summary={planLabel}
		names={planNames}
		preset={preset}
		ondefault={() => onplans(null)}
		onall={() => onplans(ALL)}
		onnone={() => onplans(new Set())}
	>
		{#snippet children(query)}
			<FilterGroups
				groups={planGroups}
				{query}
				prefix="plans"
				checked={(plan) => keysOf(plan).some(tierChecked)}
				onToggle={togglePlan}
			/>
		{/snippet}
	</FilterMenu>
	<FilterMenu
		label="Tiers"
		summary={tierLabel}
		names={tierNames}
		preset={preset}
		ondefault={() => onplans(null)}
		onall={() => onplans(ALL)}
		onnone={() => onplans(new Set())}
	>
		{#snippet children(query)}
			<FilterGroups
				groups={tierGroups}
				{query}
				prefix="tiers"
				checked={tierChecked}
				onToggle={(key) => onplans(toggleKey(selection, key, allKeys))}
			/>
		{/snippet}
	</FilterMenu>
	<FilterMenu
		label="Models"
		summary={modelLabel}
		names={modelNames}
		preset={modelPreset}
		ondefault={() => onmodels(null)}
		onall={() => onmodels(ALL_MODELS)}
		onnone={() => onmodels(new Set())}
		onconfident={() => onmodels(new Set(confidentModels))}
	>
		{#snippet children(query)}
			<FilterGroups
				groups={modelGroups}
				{query}
				prefix="models"
				checked={(key) => modelSelection === null || modelSelection.has(key)}
				onToggle={(key) => onmodels(toggleModelKey(modelSelection, key, allModelIds))}
			/>
			<p class="filter-note">Models filter the Limits section.</p>
		{/snippet}
	</FilterMenu>
	<div class="filter-option free-toggle">
		<input id="include-free-models" type="checkbox" checked={showFree} onchange={(event) => onfree(event.currentTarget.checked)} />
		<label for="include-free-models">Include free models</label>
	</div>
	<span class="filter-count">{count}</span>
</div>
