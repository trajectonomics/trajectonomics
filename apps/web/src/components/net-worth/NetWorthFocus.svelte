<script lang="ts">
import type { CompositionAt } from "../../lib/view/net-worth/composition-at"
import type { NetWorthFocus } from "../../lib/view/net-worth/focus"
import FocusAnswer from "../ui/FocusAnswer.svelte"
import Money from "../ui/Money.svelte"
import DonutLegend from "./DonutLegend.svelte"
import NetWorthDonut from "./NetWorthDonut.svelte"

interface Props {
	/** The month's answer: its label, its figure and the date it was read at. Null when no row states it. */
	focus: NetWorthFocus | null
	/** What you own and owe at this month; null where the month has no account split. */
	composition?: CompositionAt | null
}

let { focus, composition = null }: Props = $props()
</script>

{#if focus}
	{#if focus.total === null || focus.currency === null}
		<section class="border-b border-border pb-6">
			<p data-focus-note class="text-lg font-medium">{focus.label}</p>
		</section>
	{:else}
		{@const total = focus.total}
		{@const currency = focus.currency}
		<section data-focus-section aria-labelledby="net-worth-answer" class="border-b border-border pb-6">
			<h2 data-focus-heading id="net-worth-answer" class="sr-only">{focus.label}</h2>
			{#if composition}
				<div class="flex flex-col items-center gap-5 sm:flex-row sm:items-start sm:gap-10">
					<div data-focus-visual aria-hidden="true" class="shrink-0">
						<span data-focus-answer class="block">
							<NetWorthDonut {composition} size={220} />
						</span>
					</div>
					<DonutLegend {composition} />
				</div>
			{:else}
				<div data-focus-visual aria-hidden="true" class="w-full">
					<div class="flex flex-col items-start gap-1">
						<FocusAnswer><Money amount={total} {currency} compact /></FocusAnswer>
						{#if focus.when}
							<p class="text-xs text-muted-foreground">{focus.when}</p>
						{/if}
					</div>
				</div>
			{/if}
			<div class="sr-only">
				<p>
					<Money amount={total} {currency} />
					{#each focus.others as one (one.currency)}
						<span>, <Money amount={one.amount} currency={one.currency} /></span>
					{/each}
				</p>
			</div>
			{#if focus.others.length > 0}
				<ul class="mt-2 flex flex-wrap justify-end gap-x-4 text-lg tabular-nums">
					{#each focus.others as one (one.currency)}
						<li><Money amount={one.amount} currency={one.currency} /></li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
{/if}
