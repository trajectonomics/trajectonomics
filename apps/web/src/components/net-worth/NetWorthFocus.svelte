<script lang="ts">
import type { NetWorthFocus } from "../../lib/view/net-worth/focus"
import FocusAnswer from "../ui/FocusAnswer.svelte"
import FocusPoint from "../ui/FocusPoint.svelte"
import Money from "../ui/Money.svelte"
import NetWorthHistory from "./NetWorthHistory.svelte"

interface Props {
	/** The month's answer: its label, its figure and, at the As-of month, the month-end line. Null when no row states it. */
	focus: NetWorthFocus | null
}

/** The page's focus point: the month's figure, and the month-end line only where it reaches today. */
let { focus }: Props = $props()
const HEIGHT = 220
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
			{/snippet}
			{#snippet visual(tone)}
				{#if focus.points.length > 0}
					<NetWorthHistory
						points={focus.points}
						months={focus.months}
						total={total}
						when={focus.when ?? ""}
						currency={currency}
						height={HEIGHT}
						{tone}
					/>
				{:else}
					<div class="flex min-h-[120px] w-full flex-col justify-center gap-2">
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
