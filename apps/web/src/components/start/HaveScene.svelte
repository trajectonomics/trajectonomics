<script lang="ts">
import type { HaveScene as Scene } from "../../lib/view/start/have-scene"
import { START_WORDS as W } from "../../lib/view/start/words"
import type { ScenePerson } from "../../lib/view/start/you-scene"
import Avatar from "./Avatar.svelte"
import HaveBars from "./HaveBars.svelte"

interface Props {
	/** The bars, the CLI's net worth line after a save, and the summary a screen reader reads. */
	scene: Scene
	/** The adults the groups belong to: the holder, then the partner beside them. */
	people: readonly ScenePerson[]
}

let { scene, people }: Props = $props()
</script>

<!-- The Have & owe picture: the people level across the top, then their Accounts about one zero line. -->
<div class="h-full overflow-y-auto">
	<div class="flex min-h-full flex-col justify-end gap-4 p-6" aria-hidden="true" data-have-scene>
		<div class="flex items-end justify-center gap-2 sm:gap-6">
			{#each scene.groups as group (group.owner)}
				{@const person = people.find((one) => one.id === group.owner)}
				<figure class="w-24 min-w-0">
					<figcaption class="flex h-20 flex-col items-center justify-end gap-1 text-center">
						{#if person === undefined}
							<span class="text-sm font-medium">{W.shared}</span>
						{:else}
							<Avatar look={person.look} size={person.size} small />
							<span class="max-w-24 truncate text-sm font-medium">{person.name}</span>
						{/if}
					</figcaption>
				</figure>
			{/each}
		</div>
		<HaveBars groups={scene.groups} />
		{#if scene.overflow.length > 0}
			<ul class="space-y-0.5 text-center text-xs text-muted-foreground">
				{#each scene.overflow as line, index (index)}
					<li class="wrap-anywhere">{line}</li>
				{/each}
			</ul>
		{/if}
		{#if scene.netWorth !== null}
			<p class="text-center text-2xl font-semibold" data-net-worth>{scene.netWorth}</p>
		{/if}
	</div>
	<ul class="sr-only">
		{#each scene.summary as line, index (index)}<li>{line}</li>{/each}
	</ul>
</div>
