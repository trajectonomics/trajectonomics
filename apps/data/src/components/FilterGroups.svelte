<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the components it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { type FilterGroup, nameMatches } from "../lib/filter-summary"
import { planColour } from "../lib/plan-colour"
import PlanMark from "./PlanMark.svelte"

let {
	groups,
	checked,
	onToggle,
	query,
	prefix,
}: {
	groups: FilterGroup[]
	checked: (key: string) => boolean
	onToggle: (key: string) => void
	query: string
	prefix: string
} = $props()

const uid = $props.id()
</script>

{#each groups as group, groupIndex (group.plan)}
	{@const visible = group.options.filter(
		(option) => nameMatches(option.label, query) || nameMatches(group.planName, query),
	)}
	{#if visible.length > 0}
		<div class="filter-group" style={`--plan-ink: ${planColour(group.plan)}`}>
			<span class="filter-group-name">
				<PlanMark plan={group.plan} name={group.planName} size={18} />
				{group.planName}
			</span>
			{#each visible as option, optionIndex (option.key)}
				{@const id = `${uid}-${prefix}-${groupIndex}-${optionIndex}`}
				<div class="filter-option">
					<input {id} type="checkbox" checked={checked(option.key)} onchange={() => onToggle(option.key)} />
					<label for={id}>
						<span class="filter-swatch" aria-hidden="true"></span>
						<span>{option.label}</span>
						{#if option.est}<span class="filter-est">est.</span>{/if}
						{#if option.rough}<span class="filter-est">rough</span>{/if}
					</label>
				</div>
			{/each}
		</div>
	{/if}
{/each}
