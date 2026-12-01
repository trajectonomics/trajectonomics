<script lang="ts">
import type { HaveGroup } from "../../lib/view/start/have-scene"
import HaveBarRow from "./HaveBarRow.svelte"

interface Props {
	/** The owners' groups in the people row's order; one with no bar is not drawn. */
	groups: readonly HaveGroup[]
}

let { groups }: Props = $props()
const filled = $derived(groups.filter((group) => group.bars.length > 0))
</script>

<!-- One zero line down the whole picture: assets reach right of it, debts left, all on one scale. -->
{#if filled.length > 0}
	<div class="relative space-y-4 py-1">
		<span
			class="absolute inset-y-0 left-1/2 -translate-x-1/2 border-l-2 border-border"
			data-zero-line
		></span>
		{#each filled as group (group.owner)}
			<div class="space-y-2" data-bar-group={group.owner}>
				<p
					class="relative mx-auto w-fit max-w-full truncate bg-card px-2 text-xs font-medium text-muted-foreground"
					data-bar-heading
				>
					{group.name}
				</p>
				{#each group.bars as bar (bar.key)}
					<HaveBarRow {bar} />
				{/each}
			</div>
		{/each}
	</div>
{/if}
