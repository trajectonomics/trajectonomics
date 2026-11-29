<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import type { ProjectionRun } from "../../lib/contract"
import { cashflowAt, spanLine } from "../../lib/view/cashflow/at"
import { spanFocusView } from "../../lib/view/cashflow/focus"
import { yearName } from "../../lib/view/cashflow/span"
import FocusAnswer from "../ui/FocusAnswer.svelte"
import FocusPoint from "../ui/FocusPoint.svelte"
import Money from "../ui/Money.svelte"
import CashflowWaterfall from "./CashflowWaterfall.svelte"

interface Props {
	/** The projection run of the Scenario the page shows. */
	run: ProjectionRun
	/** The viewing month the page shows, `YYYY-MM`. */
	month: string
	/** The month the Reporting years start in. */
	yearStart: number
}

/** The page's focus point: the Reporting year holding the viewing month as a waterfall of its uses. */
let { run, month, yearStart }: Props = $props()
const at = $derived(cashflowAt(run, run, "year", month))
const name = $derived(at === null ? "" : yearName(at.span, yearStart))
const focus = $derived(
	at === null ? null : spanFocusView(at.span, name, run.currency, preferences.hidden),
)
const line = $derived(at === null ? "" : spanLine(at))
</script>

{#if focus}
	<div>
		<FocusPoint label={focus.label} tone={focus.short ? "warn" : "plain"}>
			{#snippet visual(tone)}
				<div class="flex min-h-[200px] w-full flex-col justify-center gap-2">
					<div class="flex min-w-0 items-baseline justify-end gap-2">
						<FocusAnswer {tone}><Money
								amount={focus.answer}
								currency={focus.currency}
								compact
							/></FocusAnswer>
						<span class="text-sm text-muted-foreground">{focus.short ? "short" : "left over"}</span>
					</div>
					<CashflowWaterfall {focus} />
				</div>
			{/snippet}
			{#snippet sr()}
				<ul>
					<li>Money in <Money amount={focus.moneyIn} currency={focus.currency} /></li>
					{#each focus.short ? [] : focus.segments.filter((segment) => !segment.accent) as segment (segment.key)}
						<li>{segment.name} <Money amount={segment.amount} currency={focus.currency} /></li>
					{/each}
					<li>
						{focus.short ? "Unmet" : "Left over"}
						<Money amount={focus.answer} currency={focus.currency} />
					</li>
				</ul>
			{/snippet}
		</FocusPoint>
		<p class="mt-2 text-sm text-muted-foreground">{line}</p>
	</div>
{/if}
