<script lang="ts">
import type { HaveBar, HaveGroup, HaveScene as Scene } from "../../lib/view/start/have-scene"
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

/** The one height both bar areas draw in, so an asset and a debt of one amount are one size. */
const BAR_AREA = "h-28"

/** The person a group belongs to, or undefined for the Shared group. */
function personOf(group: HaveGroup): ScenePerson | undefined {
	return group.owner === "shared" ? undefined : people.find((person) => person.id === group.owner)
}
</script>

{#snippet barColumn(bar: HaveBar, side: "have" | "owe")}
	<div class="relative h-full min-w-0 flex-1" data-bar-column={bar.key}>
		<span
			class="absolute inset-x-0 mx-auto w-full max-w-3 {side === 'have'
				? 'bottom-0 rounded-t bg-chart-1'
				: 'top-0 rounded-b border border-chart-5 bg-chart-5/15'}"
			style:height="{bar.size}%"
			data-bar={bar.key}
		></span>
		<span
			class="absolute inset-x-0 text-center text-[0.625rem] leading-tight wrap-anywhere"
			style="{side === 'have' ? 'bottom' : 'top'}: calc({bar.size}% + 0.25rem)"
			data-bar-text={bar.key}>{bar.text}</span
		>
	</div>
{/snippet}

<!-- The Have & owe picture: one ground line, assets rising from it, debts hanging below, grouped under their owner. -->
<div class="flex h-full flex-col justify-end gap-4 p-6">
	<div class="flex flex-col">
		<!-- A subgrid, so every group's person and asset bars share one row height and the people stand level. -->
		<div
			class="grid auto-cols-[6rem] grid-flow-col grid-rows-[auto_auto] justify-center gap-x-2 sm:gap-x-6"
		>
			{#each scene.groups as group (group.owner)}
				{@const person = personOf(group)}
				<figure class="row-span-2 grid min-w-0 grid-rows-subgrid justify-items-center">
					<figcaption class="flex h-20 flex-col items-center justify-end gap-1 text-center">
						{#if person === undefined}
							<span class="text-sm font-medium">{W.shared}</span>
						{:else}
							<Avatar look={person.look} size={person.size} small />
							<span class="max-w-24 truncate text-sm font-medium">{person.name}</span>
						{/if}
					</figcaption>
					<div
						class="flex {BAR_AREA} w-full items-end justify-center gap-1 pt-4"
						data-bar-area="have"
						aria-hidden="true"
					>
						{#each group.bars.filter((bar) => bar.side === "have") as bar (bar.key)}
							{@render barColumn(bar, "have")}
						{/each}
					</div>
				</figure>
			{/each}
		</div>
		<div class="border-t-2 border-border"></div>
		<div class="flex items-start justify-center gap-2 sm:gap-6">
			{#each scene.groups as group (group.owner)}
				<figure class="flex w-24 min-w-0 flex-col items-center">
					<div
						class="flex {BAR_AREA} w-full items-start justify-center gap-1 pb-4"
						data-bar-area="owe"
						aria-hidden="true"
					>
						{#each group.bars.filter((bar) => bar.side === "owe") as bar (bar.key)}
							{@render barColumn(bar, "owe")}
						{/each}
					</div>
				</figure>
			{/each}
		</div>
		{#if scene.overflow.length > 0}
			<ul class="mt-2 space-y-0.5 text-center text-xs text-muted-foreground">
				{#each scene.overflow as line, index (index)}
					<li class="wrap-anywhere">{line}</li>
				{/each}
			</ul>
		{/if}
	</div>
	{#if scene.netWorth !== null}
		<p class="text-center text-2xl font-semibold">{scene.netWorth}</p>
	{/if}
	<ul class="sr-only">
		{#each scene.summary as line, index (index)}<li>{line}</li>{/each}
	</ul>
</div>
