<script lang="ts">
import { START_WORDS as W } from "../../lib/view/start/words"
import { type ScenePerson, sceneSummary } from "../../lib/view/start/you-scene"
import Avatar from "./Avatar.svelte"

interface Props {
	/** The strip's first line, such as "You · 1 of 6". */
	title: string
	/** A second line, such as "Tax: after Next" or "Ploy ฿475 · Ton no tax". */
	note?: string | null
	/** The people, drawn small with their names. */
	people: readonly ScenePerson[]
	/** The picture's bars drawn small, so a phone shows the shape without a tap. */
	bars?: readonly {
		readonly key: string
		readonly side: "have" | "owe"
		readonly size: number
	}[]
	/** Opens the picture as a sheet. */
	onOpen: () => void
}

let { title, note = null, people, bars = [], onOpen }: Props = $props()
const summary = $derived(sceneSummary(people))
</script>

<!-- The phone's sticky strip (design A): the household and the picture's shape, which tapping opens full. -->
<div class="flex h-full items-center">
	<button
		type="button"
		data-start-strip
		aria-label={W.openPicture}
		class="flex h-full w-full min-w-0 flex-col justify-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
		onclick={onOpen}
	>
		<span class="flex min-w-0 flex-col">
			<span class="text-sm font-medium">{title}</span>
			{#if note !== null}<span class="truncate text-xs text-muted-foreground">{note}</span>{/if}
		</span>
		<span class="flex min-w-0 items-end gap-3 overflow-hidden">
			{#each people as person (person.id)}
				<span class="flex min-w-0 flex-col items-center">
					<Avatar look={person.look} size={person.size} small />
					<span class="max-w-16 truncate text-xs">{person.name}</span>
				</span>
			{/each}
			{#if bars.length > 0}
				<span aria-hidden="true" class="flex h-10 shrink-0 items-stretch gap-0.5">
					{#each bars as bar (bar.key)}
						<span class="flex w-1 flex-col">
							<span class="flex h-1/2 items-end"
								>{#if bar.side === "have"}<span
										class="w-full rounded-t bg-chart-1"
										style:height="{bar.size}%"
									></span>{/if}</span
							>
							<span class="border-t border-border"></span>
							<span class="flex h-1/2 items-start"
								>{#if bar.side === "owe"}<span
										class="w-full rounded-b border border-chart-5 bg-chart-5/15"
										style:height="{bar.size}%"
									></span>{/if}</span
							>
						</span>
					{/each}
				</span>
			{/if}
		</span>
	</button>
	<ul class="sr-only">
		{#each summary as line, index (index)}<li>{line}</li>{/each}
	</ul>
</div>
