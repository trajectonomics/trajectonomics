<script lang="ts">
import type { WorkScene } from "../../lib/view/start/work-scene"
import Avatar from "./Avatar.svelte"

interface Props {
	/** The adults, their jars, the shared jars and the plan's income line. */
	scene: WorkScene
}

let { scene }: Props = $props()
</script>

<!-- The Work picture: each adult in their job's outfit, their incomes in a jar below, the shared ones between. -->
<div class="flex h-full flex-col justify-end gap-6 p-6">
	<div class="relative">
		<div class="absolute inset-x-0 bottom-12 border-t-2 border-border"></div>
		<div class="relative flex items-end justify-center gap-4 sm:gap-6">
			{#each scene.people as person, index (person.id)}
				<figure class="flex min-w-0 flex-col items-center">
					<Avatar look={person.look} size={person.size} />
					<figcaption class="flex flex-col items-center gap-1 pt-1 text-center">
						<span class="max-w-24 truncate text-sm font-medium">{person.name}</span>
						<span class="text-xs text-muted-foreground">{person.age}</span>
						{#each scene.jars.get(person.id) ?? [] as line (line.key)}
							<span class="max-w-40 rounded-md bg-muted px-2 py-0.5 text-xs">{line.text}</span>
						{/each}
					</figcaption>
				</figure>
				{#if index === 0 && (scene.shared.length > 0 || scene.pot.length > 0)}
					<div class="flex max-w-40 flex-col items-center gap-1 self-end pb-8">
						{#each [...scene.shared, ...scene.pot] as line (line.key)}
							<span class="rounded-md border border-border px-2 py-0.5 text-xs">{line.text}</span>
						{/each}
					</div>
				{/if}
			{/each}
		</div>
	</div>
	{#if scene.income !== null}
		<p class="text-center text-sm font-medium">{scene.income}</p>
	{/if}
	<ul class="sr-only">
		{#each scene.summary as line, index (index)}<li>{line}</li>{/each}
	</ul>
</div>
