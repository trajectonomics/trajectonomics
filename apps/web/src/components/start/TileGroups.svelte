<script lang="ts">
import { TILES, type TileId } from "../../lib/view/start/tiles"
import { START_WORDS as W } from "../../lib/view/start/words"
import { cx } from "../ui/cx"
import Icon from "../ui/Icon.svelte"

interface Props {
	/** The tile whose form is open, if any. */
	chosen: TileId | null
	onChoose: (id: TileId) => void
}

let { chosen, onChoose }: Props = $props()
/** A tile looks like an outline button, but a hover never fills it: a filled box is a primary action (#707). */
const TILE =
	"rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
const HAVE = TILES.filter((tile) => tile.side === "have")
const OWE = TILES.filter((tile) => tile.side === "owe")
</script>

<div class="space-y-4">
	<div class="space-y-2">
		<h2 id="start-have" class="text-sm font-medium">{W.have}</h2>
		<div role="group" aria-labelledby="start-have" class="flex flex-wrap gap-2">
			{#each HAVE as tile (tile.id)}
				<button
					type="button"
					id="start-tile-{tile.id}"
					aria-pressed={chosen === tile.id}
					class={cx(
						TILE,
						"flex items-center gap-2",
						chosen === tile.id && "border-accent ring-2 ring-accent",
					)}
					onclick={() => onChoose(tile.id)}
				>
					<Icon name={tile.icon} class="size-4" />
					<span>{tile.label}</span>
				</button>
			{/each}
		</div>
	</div>
	<div class="space-y-2">
		<h2 id="start-owe" class="text-sm font-medium">{W.owe}</h2>
		<div role="group" aria-labelledby="start-owe" class="flex flex-wrap gap-2">
			{#each OWE as tile (tile.id)}
				<button
					type="button"
					id="start-tile-{tile.id}"
					aria-pressed={chosen === tile.id}
					class={cx(
						TILE,
						"flex items-center gap-2",
						chosen === tile.id && "border-accent ring-2 ring-accent",
					)}
					onclick={() => onChoose(tile.id)}
				>
					<Icon name={tile.icon} class="size-4" />
					<span>{tile.label}</span>
				</button>
			{/each}
		</div>
	</div>
</div>
