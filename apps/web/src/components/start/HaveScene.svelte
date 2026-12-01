<script lang="ts">
import type { HaveGroup, HaveScene as Scene } from "../../lib/view/start/have-scene"
import { START_WORDS as W } from "../../lib/view/start/words"
import type { ScenePerson } from "../../lib/view/start/you-scene"
import Avatar from "./Avatar.svelte"

interface Props {
	/** The bars, the CLI's net worth line after a save, and the summary a screen reader reads. */
	scene: Scene
	/** The adults the bars are grouped under: the holder, then the partner beside them. */
	people: readonly ScenePerson[]
}

let { scene, people }: Props = $props()

/** The person a group belongs to, or undefined for the Shared group. */
function personOf(group: HaveGroup): ScenePerson | undefined {
	return group.owner === "shared" ? undefined : people.find((person) => person.id === group.owner)
}
</script>

<!-- The Have & owe picture: one ground line, assets rising from it, debts hanging below, grouped under their owner. -->
<div class="flex h-full flex-col justify-end gap-4 p-6">
	<div class="flex flex-col">
		<!-- A subgrid, so every group's figure, asset labels and bars share one row height and the people stand level. -->
		<div class="grid auto-cols-[6rem] grid-flow-col grid-rows-[auto_auto_auto] justify-center gap-x-2 sm:gap-x-6">
			{#each scene.groups as group (group.owner)}
				{@const person = personOf(group)}
				<figure class="row-span-3 grid min-w-0 grid-rows-subgrid justify-items-center">
					<figcaption class="flex h-20 flex-col items-center justify-end gap-1 text-center">
						{#if person === undefined}
							<span class="text-sm font-medium">{W.shared}</span>
						{:else}
							<Avatar look={person.look} size={person.size} small />
							<span class="max-w-24 truncate text-sm font-medium">{person.name}</span>
						{/if}
					</figcaption>
					<div class="flex w-full flex-col justify-end gap-0.5 pt-1 text-center text-xs">
						{#each group.bars.filter((bar) => bar.side === "have") as bar (bar.key)}
							<span class="wrap-anywhere">{bar.text}</span>
						{/each}
					</div>
					<div class="flex h-28 w-full items-end justify-center gap-1">
						{#each group.bars.filter((bar) => bar.side === "have") as bar (bar.key)}
							<span
								class="min-w-1 max-w-3 flex-1 rounded-t bg-chart-1"
								style:height="{bar.size}%"
							></span>
						{/each}
					</div>
				</figure>
			{/each}
		</div>
		<div class="border-t-2 border-border"></div>
		<div class="flex items-start justify-center gap-2 sm:gap-6">
			{#each scene.groups as group (group.owner)}
				<figure class="flex w-24 min-w-0 flex-col items-center">
					<div class="flex h-24 w-full items-start justify-center gap-1">
						{#each group.bars.filter((bar) => bar.side === "owe") as bar (bar.key)}
							<!-- A debt is the theme's chart-5, the chart colour the Dashboard marks a debt with, outlined so it never reads as an asset. -->
							<span
								class="min-w-1 max-w-3 flex-1 rounded-b border border-chart-5 bg-chart-5/15"
								style:height="{bar.size}%"
							></span>
						{/each}
					</div>
					<figcaption class="mt-1 flex w-full flex-col gap-0.5 text-center text-xs">
						{#each group.bars.filter((bar) => bar.side === "owe") as bar (bar.key)}
							<span class="wrap-anywhere">{bar.text}</span>
						{/each}
						{#each group.more as line, index (index)}
							<span class="wrap-anywhere text-muted-foreground">{line}</span>
						{/each}
					</figcaption>
				</figure>
			{/each}
		</div>
	</div>
	{#if scene.netWorth !== null}
		<p class="text-center text-2xl font-semibold">{scene.netWorth}</p>
	{/if}
	<ul class="sr-only">
		{#each scene.summary as line, index (index)}<li>{line}</li>{/each}
	</ul>
</div>
