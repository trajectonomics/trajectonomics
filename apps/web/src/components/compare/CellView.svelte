<script lang="ts">
import type { Cell } from "../../lib/view/compare"
import Icon from "../ui/Icon.svelte"
import Money from "../ui/Money.svelte"

interface Props {
	cell: Cell
}

/** A figure cell: a money string or a word, with its stated direction and its note under it. */
let { cell }: Props = $props()
const value = $derived(cell.value)
</script>

<span class="block">
	<span class="inline-flex items-center gap-1">
		{#if cell.direction}
			<Icon
				name={cell.direction === "up" ? "trending-up" : "trending-down"}
				class={cell.direction === "up" ? "size-3.5 text-success" : "size-3.5 text-accent"}
			/>
		{/if}
		{#if value.kind === "money"}
			<Money amount={value.amount} />
		{:else}
			<span>{value.text}</span>
		{/if}
	</span>
	{#if cell.note}
		<span class="mt-0.5 block text-xs text-muted-foreground">{cell.note}</span>
	{/if}
</span>
