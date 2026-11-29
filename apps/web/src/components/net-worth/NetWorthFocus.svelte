<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import type { NetWorthFocus } from "../../lib/view/net-worth/focus"
import type { WealthView } from "../../lib/view/net-worth/wealth-view"
import { wealthWords } from "../../lib/view/net-worth/wealth-words"
import FocusAnswer from "../ui/FocusAnswer.svelte"
import FocusPoint from "../ui/FocusPoint.svelte"
import Money from "../ui/Money.svelte"
import WealthChart from "./WealthChart.svelte"
import WealthTable from "./WealthTable.svelte"

interface Props {
	/** The month's answer: its label, its figure and, at the As-of month, the month-end line. Null when no row states it. */
	focus: NetWorthFocus | null
	/** The stacked chart, shown at every month a Read states; null when no column can be drawn. */
	wealth?: WealthView | null
}

let { focus, wealth = null }: Props = $props()
const HEIGHT = 220
const hidden = $derived(preferences.hidden)
</script>

{#if focus}
	{#if focus.total === null || focus.currency === null}
		<section class="border-b border-border pb-6">
			<p data-focus-note class="text-lg font-medium">{focus.label}</p>
		</section>
	{:else}
		{@const total = focus.total}
		{@const currency = focus.currency}
		<FocusPoint label={focus.label}>
			{#snippet sr()}
				<p>
					<Money amount={total} currency={currency} />
					{#each focus.others as one (one.currency)}
						<span>, <Money amount={one.amount} currency={one.currency} /></span>
					{/each}
				</p>
				{#if wealth}<WealthTable words={wealthWords(wealth.columns, hidden)} />{/if}
			{/snippet}
			{#snippet visual(tone)}
				{#if wealth}
					<WealthChart {wealth} height={HEIGHT}>
						{#snippet answer()}
							<FocusAnswer {tone}><Money amount={total} {currency} compact /></FocusAnswer>
						{/snippet}
					</WealthChart>
				{:else}
					<div class="flex min-h-[200px] w-full flex-col justify-center gap-2">
						<div class="flex justify-end">
							<FocusAnswer {tone}><Money amount={total} {currency} compact /></FocusAnswer>
						</div>
						{#if focus.when}
							<p class="text-right text-xs text-muted-foreground">{focus.when}</p>
						{/if}
					</div>
				{/if}
				{#if focus.others.length > 0}
					<ul class="mt-2 flex flex-wrap justify-end gap-x-4 text-lg tabular-nums">
						{#each focus.others as one (one.currency)}
							<li><Money amount={one.amount} currency={one.currency} /></li>
						{/each}
					</ul>
				{/if}
			{/snippet}
		</FocusPoint>
	{/if}
{/if}
