<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import {
	type FilterGroup,
	modelsFilterLabel,
	plansFilterLabel,
	tiersFilterLabel,
} from "../lib/filter-summary"
import type { ModelSelection } from "../lib/model-selection"
import {
	ALL,
	activePreset,
	allSelectorKeys,
	isSelected,
	measuredKeys,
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
	count,
	dirty,
	onplans,
	onmodels,
	onreset,
}: {
	groups: SelectorGroup[]
	modelGroups: FilterGroup[]
	/** Every model in the usage rows, once each, including any no menu group lists. */
	modelIds: readonly string[]
	selection: Selection
	modelSelection: ModelSelection
	count: string
	dirty: boolean
	onplans: (selection: Selection) => void
	onmodels: (selection: ModelSelection) => void
	onreset: () => void
} = $props()

const preset = $derived(activePreset(selection, groups))
const allKeys = $derived(allSelectorKeys(groups))
const allModelIds = $derived([...modelIds])
const measured = $derived(measuredKeys(groups))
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
const modelLabel = $derived(modelsFilterLabel(modelSelection, allModelIds.length))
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
 * The default (null) and All tiers both select every tier for the filtered sections, so toggling
 * from either starts from every key. Only By model hides scaled tiers in the default, as a view
 * of the chart, not as a filter: a checkbox here never disagrees with Value or My real mix.
 */
function toggleKey(current: Selection, key: string, base: Iterable<string>): Set<string> {
	const next = new Set(current === null || current === ALL ? base : current)
	if (next.has(key)) next.delete(key)
	else next.add(key)
	return next
}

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
		onall={() => onplans(ALL)}
		onnone={() => onplans(new Set())}
	>
		{#snippet children(query)}
			<div class="filter-presets" role="group" aria-label="Tier preset">
				<button
					class="filter-preset"
					type="button"
					aria-pressed={preset === "default"}
					onclick={() => onplans(null)}
				>
					Default
				</button>
				<button
					class="filter-preset"
					type="button"
					aria-pressed={preset === "all"}
					onclick={() => onplans(ALL)}
				>
					All tiers
				</button>
				<button
					class="filter-preset"
					type="button"
					aria-pressed={preset === "measured"}
					onclick={() => onplans(new Set(measured))}
				>
					Measured only
				</button>
			</div>
			<FilterGroups
				groups={tierGroups}
				{query}
				prefix="tiers"
				checked={tierChecked}
				onToggle={(key) =>
					onplans(toggleKey(selection, key, allKeys))}
			/>
		{/snippet}
	</FilterMenu>
	<FilterMenu
		label="Models"
		summary={modelLabel}
		names={modelNames}
		onall={() => onmodels(null)}
		onnone={() => onmodels(new Set())}
	>
		{#snippet children(query)}
			<FilterGroups
				groups={modelGroups}
				{query}
				prefix="models"
				checked={(key) => modelSelection === null || modelSelection.has(key)}
				onToggle={(key) => onmodels(toggleKey(modelSelection, key, allModelIds))}
			/>
			<p class="filter-note">Models filter the Limits and Cache sections.</p>
		{/snippet}
	</FilterMenu>
	<span class="filter-count">{count}</span>
	{#if dirty}
		<button class="filter-reset" type="button" onclick={onreset}>Reset</button>
	{/if}
</div>
