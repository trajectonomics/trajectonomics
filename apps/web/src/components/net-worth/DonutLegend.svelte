<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import { AMOUNT_MASK } from "../../lib/format"
import type { CompositionAt, DonutPart, PartTone } from "../../lib/view/net-worth/composition-at"
import Money from "../ui/Money.svelte"

interface Props {
	composition: CompositionAt
}

let { composition }: Props = $props()

const COLOUR: Record<PartTone, string> = {
	one: "var(--color-chart-1)",
	two: "var(--color-chart-2)",
	three: "var(--color-chart-3)",
	other: "var(--color-muted-foreground)",
	debt: "var(--color-chart-4)",
}

/** A grouped part holds several exact figures, so it has no single compact amount to show. */
function isFigure(amount: string): boolean {
	// A whole decimal string only: an "Other" row joins several figures and shows none of its own.
	return /^-?\d+(\.\d+)?$/.test(amount)
}
</script>

{#snippet rows(parts: readonly DonutPart[])}
	<ul class="space-y-1.5">
		{#each parts as part (part.key)}
			<li title={preferences.hidden ? undefined : part.amount} class="flex items-center justify-between gap-3">
				<span class="flex min-w-0 items-center gap-2">
					<span
						aria-hidden="true"
						class="inline-block size-2.5 shrink-0 rounded-sm"
						style:background-color={COLOUR[part.tone]}
						style:opacity={part.tone === "other" ? 0.4 : 1}
						style:background-image={part.tone === "debt"
							? "repeating-linear-gradient(45deg, transparent 0 2px, var(--color-background) 2px 4px)"
							: undefined}
					></span>
					<span class="min-w-0 truncate">{part.label}</span>
				</span>
				{#if isFigure(part.amount)}
					<Money amount={part.amount} compact />
				{:else}
					<span class="sr-only">{preferences.hidden ? AMOUNT_MASK : part.amount}</span>
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<!-- The names and exact figures behind the picture; the picture itself carries no labels. -->
<div data-net-worth-legend class="w-full min-w-0 space-y-3 text-sm">
	<p class="text-xs text-muted-foreground">{composition.caption}</p>
	<section aria-labelledby="donut-own-title" class="space-y-1.5">
		<h3 id="donut-own-title" class="text-xs font-medium text-muted-foreground">You own</h3>
		{@render rows(composition.assets)}
	</section>
	{#if composition.debts.length > 0}
		<section aria-labelledby="donut-owe-title" class="space-y-1.5">
			<h3 id="donut-owe-title" class="text-xs font-medium text-muted-foreground">You owe</h3>
			{@render rows(composition.debts)}
		</section>
	{/if}
	<p
		data-net-worth-total
		title={preferences.hidden ? undefined : (composition.total ?? undefined)}
		class="flex items-center justify-between gap-3 border-t border-border pt-2 font-bold"
	>
		<span>Net worth</span>
		{#if composition.total === null}
			<span>—</span>
		{:else}
			<Money amount={composition.total} currency={composition.currency} compact />
		{/if}
	</p>
</div>
