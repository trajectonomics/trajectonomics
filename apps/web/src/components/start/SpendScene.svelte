<script lang="ts">
import type { SpendScene as Scene, SceneDependent } from "../../lib/view/start/spend-scene"
import Avatar from "./Avatar.svelte"

interface Props {
	/** The adults, their costs, the shared ones, the dependents and the plan's totals after a save. */
	scene: Scene
}

let { scene }: Props = $props()

/** The dependents drawn beside one payer. */
function beside(payer: string): readonly SceneDependent[] {
	return scene.dependents.filter((one) => one.payer === payer)
}
</script>

<!-- The Spending picture: each adult with the costs they own and the dependents beside them, the shared between. -->
<div class="flex h-full flex-col justify-end gap-6 p-6">
	<div class="relative">
		<div class="absolute inset-x-0 bottom-12 border-t-2 border-border"></div>
		<div class="relative flex items-end justify-center gap-4 sm:gap-6">
			{#each scene.adults as adult, index (adult.id)}
				<div class="flex min-w-0 items-end gap-2">
					<figure class="flex min-w-0 flex-col items-center">
						<Avatar look={adult.look} size={adult.size} />
						<figcaption class="flex flex-col items-center gap-1 pt-1 text-center">
							<span class="max-w-24 truncate text-sm font-medium">{adult.name}</span>
							{#each scene.lines.get(adult.id) ?? [] as line (line.key)}
								<span class="max-w-40 rounded-md bg-muted px-2 py-0.5 text-xs">{line.text}</span>
							{/each}
						</figcaption>
					</figure>
					{#each beside(adult.id) as dependent (dependent.person.id)}
						<figure class="flex min-w-0 flex-col items-center">
							<Avatar look={dependent.person.look} size={dependent.person.size} />
							<figcaption class="flex flex-col items-center gap-1 pt-1 text-center">
								<span class="max-w-20 truncate text-xs font-medium">{dependent.person.name}</span>
								{#if dependent.tag !== null}
									<span class="max-w-40 rounded-md border border-border px-2 py-0.5 text-xs">{dependent.tag}</span>
								{/if}
							</figcaption>
						</figure>
					{/each}
				</div>
				{#if index === 0 && ((scene.lines.get("shared") ?? []).length > 0 || beside("shared").length > 0)}
					<div class="flex max-w-40 flex-col items-center gap-1 self-end pb-8">
						{#each scene.lines.get("shared") ?? [] as line (line.key)}
							<span class="rounded-md border border-border px-2 py-0.5 text-xs">{line.text}</span>
						{/each}
						{#each beside("shared") as dependent (dependent.person.id)}
							<Avatar look={dependent.person.look} size={dependent.person.size} />
							<span class="text-xs font-medium">{dependent.person.name}</span>
							{#if dependent.tag !== null}
								<span class="rounded-md border border-border px-2 py-0.5 text-xs">{dependent.tag}</span>
							{/if}
						{/each}
					</div>
				{/if}
			{/each}
		</div>
	</div>
	{#if scene.spending !== null}<p class="text-center text-sm font-medium">{scene.spending}</p>{/if}
	{#if scene.balance !== null}<p class="text-center text-sm">{scene.balance}</p>{/if}
	<ul class="sr-only">
		{#each scene.summary as line, index (index)}<li>{line}</li>{/each}
	</ul>
</div>
