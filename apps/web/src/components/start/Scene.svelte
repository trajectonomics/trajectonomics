<script lang="ts">
import { type ScenePerson, sceneSummary } from "../../lib/view/start/you-scene"
import Avatar from "./Avatar.svelte"

interface Props {
	/** The people on the ground line, in picture order. */
	people: readonly ScenePerson[]
}

let { people }: Props = $props()
const summary = $derived(sceneSummary(people))
</script>

<!-- The left half's picture (design A): a ground line, each person standing on it, and the names and ages below. -->
<div class="flex h-full flex-col justify-end gap-6 p-6">
	<div class="relative">
		<div class="absolute inset-x-0 bottom-12 border-t-2 border-border"></div>
		<div class="relative flex items-end justify-center gap-4 sm:gap-6">
			{#each people as person (person.id)}
				<figure class="flex min-w-0 flex-col items-center">
					<Avatar look={person.look} size={person.size} />
					<figcaption
						class="flex h-12 flex-col items-center justify-start pt-1 text-center"
					>
						<span class="max-w-24 truncate text-sm font-medium">{person.name}</span>
						<span class="text-xs text-muted-foreground">{person.age}</span>
					</figcaption>
				</figure>
			{/each}
		</div>
	</div>
	<ul class="sr-only">
		{#each summary as line, index (index)}<li>{line}</li>{/each}
	</ul>
</div>
