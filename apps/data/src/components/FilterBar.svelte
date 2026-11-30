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
import { activePreset, allSelectorKeys, isSelected, type Selection } from "../lib/plan-selection"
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
const measured = $derived(
	groups.flatMap((group) =>
		group.options.filter((option) => !option.scaled).map((option) => option.key),
	),
)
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

function toggleKey(current: Selection, key: string, keys: readonly string[]): Set<string> {
	const next = current === null ? new Set(keys) : new Set(current)
	if (next.has(key)) next.delete(key)
	else next.add(key)
	return next
}

function togglePlan(plan: string): void {
	const keys = keysOf(plan)
	const next = selection === null ? new Set(allKeys) : new Set(selection)
	// A plan showing any tier is checked, so a click on it hides the whole plan.
	const anyOn = keys.some((key) => next.has(key))
	for (const key of keys) {
		if (anyOn) next.delete(key)
		else next.add(key)
	}
	onplans(next)
}

function planChecked(plan: string): boolean {
	return keysOf(plan).some((key) => isSelected(selection, key))
}
</script>

<div class="filter-bar" role="group" aria-label="Filter the data">
	<FilterMenu
		label="Plans"
		summary={planLabel}
		names={planNames}
		onall={() => onplans(null)}
		onnone={() => onplans(new Set())}
	>
		{#snippet children(query)}
			<FilterGroups
				groups={planGroups}
				{query}
				prefix="plans"
				checked={planChecked}
				onToggle={togglePlan}
			/>
		{/snippet}
	</FilterMenu>
	<FilterMenu
		label="Tiers"
		summary={tierLabel}
		names={tierNames}
		onall={() => onplans(new Set(allKeys))}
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
					onclick={() => onplans(new Set(allKeys))}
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
				checked={(key) => isSelected(selection, key)}
				onToggle={(key) => onplans(toggleKey(selection, key, allKeys))}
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
