<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import type { ProjectionChance, ProjectionRun, Read } from "../../lib/contract"
import type { Terms } from "../../lib/view/projection/terms"
import { withdrawalsView } from "../../lib/view/withdrawals"
import { withdrawalsFocusView } from "../../lib/view/withdrawals/focus"
import { cx } from "../ui/cx"
import FocusAnswer from "../ui/FocusAnswer.svelte"
import FocusPoint from "../ui/FocusPoint.svelte"
import Money from "../ui/Money.svelte"
import ReadView from "../ui/ReadView.svelte"

interface Props {
	read: Read<ProjectionRun>
	/** The plan's chance read, when the Snapshot has one. */
	chance: Read<ProjectionChance> | undefined
	terms: Terms
	/** The plan the projection is of, which names the Read in an error. */
	plan: string
	/** The viewing month the page shows, `YYYY-MM`. */
	month: string
}

/** The page's focus point: the viewing month's Rule year as columns, its amount on its own column. */
let { read, chance, terms, plan, month }: Props = $props()
const view = $derived(
	withdrawalsView(read.ok ? read.data : null, chance?.ok === true ? chance.data : null),
)
/**
 * The edge each column's tick hugs: a column in the left half starts its label at its left edge, one in the right
 * half ends it at its right edge, so a month wider than a narrow column spills towards the middle and never past
 * the chart.
 */
function tickEdge(index: number, count: number): string {
	return index < count / 2 ? "justify-start" : "justify-end"
}
</script>

<ReadView {read} label={`The projection of ${plan}`}>
	{#snippet children()}
		{@const focus = withdrawalsFocusView(view, terms, preferences.hidden, month)}
		{#if focus}
			<FocusPoint label={focus.label}>
				{#snippet visual(tone)}
					<div class="flex min-h-[220px] w-full flex-col justify-end">
						<div class="min-h-12 shrink-0">
							<FocusAnswer {tone}><Money
									amount={focus.amount}
									currency={focus.currency}
									compact
								/></FocusAnswer>
						</div>
						<div class="flex h-[150px] w-full items-end gap-1 pt-2">
							{#each focus.heights as height, index (index)}
								<span class="flex h-full flex-1 items-end">
									<span
										data-active-rule-year={index === focus.active ? index : undefined}
										class={cx(
											"w-full rounded-t-sm",
											index === focus.active
												? "bg-accent print:bg-foreground/40"
												: "bg-foreground/20",
										)}
										style:height="{height}%"
									></span>
								</span>
							{/each}
						</div>
						<div class="mt-2 flex w-full gap-1 text-xs text-muted-foreground">
							{#each focus.heights as _height, index (index)}
								<span
									class={cx(
										"flex min-w-0 flex-1 whitespace-nowrap",
										tickEdge(index, focus.heights.length),
									)}
								>
									{#if index === focus.active}
										<span data-rule-year-tick={index}>{focus.picked}</span>
									{/if}
								</span>
							{/each}
						</div>
						{#if focus.share !== ""}
							<p class="text-right text-xs tabular-nums text-muted-foreground"
								>{focus.share} of savings</p
							>
						{/if}
					</div>
				{/snippet}
			</FocusPoint>
			{#if focus.sentence}
				<p class="mt-2 text-sm text-muted-foreground">{focus.sentence}</p>
			{/if}
		{/if}
	{/snippet}
</ReadView>
