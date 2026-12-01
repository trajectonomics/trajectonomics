<script lang="ts">
import { START_WORDS as W } from "../../lib/view/start/words"
import { type ScenePerson, sceneSummary } from "../../lib/view/start/you-scene"
import Avatar from "./Avatar.svelte"

interface Props {
	/** The strip's first line, such as "You · 1 of 6". */
	title: string
	/** The people, drawn small with their names. */
	people: readonly ScenePerson[]
	/** Opens the picture as a sheet. */
	onOpen: () => void
}

let { title, people, onOpen }: Props = $props()
const summary = $derived(sceneSummary(people))
</script>

<!-- The phone's sticky strip (design A): tapping it opens the full picture as a sheet. -->
<div class="flex h-full items-center">
	<button
		type="button"
		data-start-strip
		aria-label={W.openPicture}
		class="flex h-full w-full min-w-0 flex-col justify-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
		onclick={onOpen}
	>
		<span class="text-sm font-medium">{title}</span>
		<span class="flex min-w-0 items-end gap-3 overflow-hidden">
			{#each people as person (person.id)}
				<span class="flex min-w-0 flex-col items-center">
					<Avatar look={person.look} size={person.size} small />
					<span class="max-w-16 truncate text-xs">{person.name}</span>
				</span>
			{/each}
		</span>
	</button>
	<ul class="sr-only">
		{#each summary as line, index (index)}<li>{line}</li>{/each}
	</ul>
</div>
