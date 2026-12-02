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

/** The income echoes drawn under one adult, or none. */
function incomesFor(id: string): readonly string[] {
	return scene.echo.incomes.find((one) => one.person === id)?.lines ?? []
}
</script>

<!-- The Tax picture: the adults with their incomes and claims, then the Tax box or the CLI's figure. -->
<div class="h-full overflow-y-auto">
	<div class="flex min-h-full flex-col justify-end gap-4 p-6" aria-hidden="true" data-tax-scene>
		<div class="flex items-end justify-center gap-2 sm:gap-4">
			{#each adults as person, index (person.id)}
				{#if index === 1 && scene.echo.ring}
					<span class="rounded-full border border-border px-2 py-0.5 text-xs">married</span>
				{/if}
				<figure class="flex w-28 min-w-0 flex-col items-center gap-1">
					<Avatar look={person.look} size={person.size} small />
					<figcaption class="flex max-w-28 flex-col items-center gap-0.5 text-center">
						<span class="truncate text-sm font-medium">{person.name}</span>
						{#each incomesFor(person.id) as line (line)}
							<span class="max-w-40 truncate rounded-md bg-muted px-2 py-0.5 text-xs">{line}</span>
						{/each}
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
		{:else if scene.echo.tax !== null}
			<div class="flex flex-col items-center gap-2">
				<div class="flex flex-wrap items-start justify-center gap-2">
					{#each scene.echo.lines as line (line.key)}
						<TaxSlice {line} />
					{/each}
				</div>
				<span
					data-tax-box
					class="rounded-lg border-2 border-border px-6 py-2 text-sm font-semibold"
					>{scene.echo.tax}</span
				>
			</div>
		{/if}
	</div>
	<ul class="sr-only">
		{#each scene.summary as line, index (index)}<li>{line}</li>{/each}
	</ul>
</div>
