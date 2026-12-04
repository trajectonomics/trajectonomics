<script lang="ts">
import type { Words } from "../../lib/view/words"
import Sentence from "../routing/Sentence.svelte"
import Money from "../ui/Money.svelte"

interface Props {
	/** The baseline's value of a field the session changed, or undefined when the session left it alone. */
	was: string | Words | undefined
	/** Whether the text is an amount, which hides with the other amounts. */
	money?: boolean
	/** A card's short form, truncated toward zero: the exact figure stays in the screen-reader text. */
	compact?: boolean
	currency?: string | undefined
}

/** The plan's stored value, struck through beside the value the what-if holds, and named for a screen reader. */
let { was, money = false, compact = false, currency }: Props = $props()
</script>

{#if was !== undefined}
	<s class="ml-2 text-sm text-muted-foreground"
		><span class="sr-only">Baseline: </span>{#if typeof was === "string"}{#if money}<Money amount={was} {currency} {compact} />{:else}{was === "" ? "none" : was}{/if}{:else}<Sentence parts={was.parts} currency={currency ?? ""} />{/if}</s
	>
{/if}
