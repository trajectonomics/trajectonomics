<script lang="ts">
import type { HaveScene as Scene } from "../../lib/view/start/have-scene"

interface Props {
	/** The bars, the CLI's net worth line after a save, and the summary a screen reader reads. */
	scene: Scene
}

let { scene }: Props = $props()
</script>

<!-- The Have & owe picture: assets rise from the ground line, debts fall from it, one bar per Account. -->
<div class="flex h-full flex-col justify-center gap-6 p-6">
	{#if scene.bars.length > 0}
		<div class="flex flex-wrap items-start justify-center gap-3">
			{#each scene.bars as bar (bar.key)}
				<figure class="flex w-20 flex-col items-center">
					<div class="flex h-24 w-10 items-end justify-center">
						{#if bar.side === "have"}
							<span
								class="min-h-0.5 w-full rounded-t bg-chart-1"
								style:height="{bar.size}%"
							></span>
						{/if}
					</div>
					<div class="w-full border-t-2 border-border"></div>
					<div class="flex h-24 w-10 items-start justify-center">
						{#if bar.side === "owe"}
							<span
								class="min-h-0.5 w-full rounded-b bg-chart-2"
								style:height="{bar.size}%"
							></span>
						{/if}
					</div>
					<figcaption class="mt-1 max-w-20 text-center text-xs">{bar.text}</figcaption>
				</figure>
			{/each}
		</div>
	{/if}
	{#if scene.netWorth !== null}
		<p class="text-center text-sm font-medium">{scene.netWorth}</p>
	{/if}
	<ul class="sr-only">
		{#each scene.summary as line, index (index)}<li>{line}</li>{/each}
	</ul>
</div>
