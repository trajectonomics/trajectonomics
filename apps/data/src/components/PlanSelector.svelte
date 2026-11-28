<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the components it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { planColour } from "../lib/plan-colour"
import {
	isSelected,
	type Selection,
	type SelectorGroup,
	type SelectorOption,
} from "../lib/plan-selection"
import PlanMark from "./PlanMark.svelte"

let {
	options,
	selection,
	onchange,
}: {
	options: SelectorGroup[]
	selection: Selection
	onchange: (selection: Selection) => void
} = $props()

const allKeys = $derived(options.flatMap((group) => group.options.map((option) => option.key)))

function toggle(key: string): void {
	const next = selection === null ? new Set(allKeys) : new Set(selection)
	if (next.has(key)) next.delete(key)
	else next.add(key)
	onchange(next)
}

function measuredOnly(): void {
	const measured = options.flatMap((group) =>
		group.options.filter((option) => !option.scaled).map((option) => option.key),
	)
	onchange(new Set(measured))
}

function tierLabel(option: SelectorOption): string {
	return option.tier ?? "All tiers"
}
</script>

<div class="plan-selector" role="group" aria-label="Plans and tiers shown">
	<div class="plan-selector-groups">
		{#each options as group (group.plan)}
			<div class="plan-selector-group" style={`--plan-ink: ${planColour(group.plan)}`}>
				<span class="plan-selector-name">
					<PlanMark plan={group.plan} name={group.planName} size={18} />
					{group.planName}
				</span>
				{#each group.options as option (option.key)}
					<button
						class="plan-selector-chip"
						type="button"
						aria-pressed={isSelected(selection, option.key)}
						onclick={() => toggle(option.key)}
					>
						<span class="plan-selector-swatch" aria-hidden="true"></span>
						<span>{tierLabel(option)}</span>
						{#if option.scaled}<span class="plan-selector-est">est.</span>{/if}
					</button>
				{/each}
			</div>
		{/each}
	</div>
	<div class="plan-selector-presets" role="group" aria-label="Selection">
		<button class="plan-selector-preset" type="button" onclick={() => onchange(null)}>All</button>
		<button class="plan-selector-preset" type="button" onclick={measuredOnly}>Measured only</button>
		<button class="plan-selector-preset" type="button" onclick={() => onchange(new Set())}>
			Clear
		</button>
	</div>
</div>
