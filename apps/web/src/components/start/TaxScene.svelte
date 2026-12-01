<script lang="ts">
import type { TaxScene as Scene } from "../../lib/view/start/tax-scene"
import Avatar from "./Avatar.svelte"
import TaxFigure from "./TaxFigure.svelte"
import TaxSlice from "./TaxSlice.svelte"

interface Props {
	/** The echo, the after-save figure, the adults and the summary a screen reader reads. */
	scene: Scene
}

let { scene }: Props = $props()
const adults = $derived(scene.people.filter((person) => person.role !== "dependent"))

/** The claim chips drawn under one adult, or none. */
function chipsFor(id: string): readonly string[] {
	return scene.echo.chips.find((one) => one.person === id)?.chips ?? []
}
</script>

<!-- The Tax picture: the adults with their claims, the married ring and filing tag, then the wedges or the figure. -->
<div class="h-full overflow-y-auto">
	<div class="flex min-h-full flex-col justify-end gap-4 p-6" aria-hidden="true" data-tax-scene>
		<div class="flex items-end justify-center gap-2 sm:gap-4">
			{#each adults as person, index (person.id)}
				{#if index === 1 && scene.echo.ring}
					<span class="rounded-full border border-border px-2 py-0.5 text-xs">married</span>
				{/if}
				<figure class="flex w-24 min-w-0 flex-col items-center gap-1">
					<Avatar look={person.look} size={person.size} small />
					<figcaption class="flex max-w-24 flex-col items-center gap-0.5 text-center">
						<span class="truncate text-sm font-medium">{person.name}</span>
						{#each chipsFor(person.id) as chip (chip)}
							<span class="rounded-full bg-muted px-2 py-0.5 text-xs whitespace-nowrap">{chip}</span>
						{/each}
					</figcaption>
				</figure>
			{/each}
		</div>
		{#if scene.echo.tag !== null}
			<p class="text-center text-sm text-muted-foreground">{scene.echo.tag}</p>
		{/if}
		{#if scene.figure !== null}
			<TaxFigure figure={scene.figure} />
		{:else}
			<div class="flex flex-wrap items-start justify-center gap-3">
				{#each scene.echo.wedges as wedge (wedge.key)}
					<TaxSlice {wedge} />
				{/each}
			</div>
		{/if}
	</div>
	<ul class="sr-only">
		{#each scene.summary as line, index (index)}<li>{line}</li>{/each}
	</ul>
</div>
