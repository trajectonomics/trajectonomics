<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import type { ProjectionRun } from "../../lib/contract"
import { SNAPSHOT_YEAR_START } from "../../lib/snapshot/breakdown"
import { cashflowAt } from "../../lib/view/cashflow/at"
import { spanFocusView } from "../../lib/view/cashflow/focus"
import { yearName } from "../../lib/view/cashflow/span"
import { spanSentence } from "../../lib/view/viewing-date/words"
import EmptyState from "../ui/EmptyState.svelte"
import FocusAnswer from "../ui/FocusAnswer.svelte"
import FocusPoint from "../ui/FocusPoint.svelte"
import Money from "../ui/Money.svelte"
import CashflowBar from "./CashflowBar.svelte"

interface Props {
	/** The projection run of the Scenario the page shows. */
	run: ProjectionRun
	/** The viewing month the page shows, `YYYY-MM`. */
	month: string
}

/** The page's focus point: the Reporting year holding the viewing month as one bar of its uses. */
let { run, month }: Props = $props()
const at = $derived(cashflowAt(run, run, "year", month))
const name = $derived(at === null ? "" : yearName(at.span, SNAPSHOT_YEAR_START))
const focus = $derived(
	at === null ? null : spanFocusView(at.span, name, run.currency, preferences.hidden),
)
const line = $derived(
	at === null
		? ""
		: `${at.sentence ?? ""}${at.sentence === null ? "" : " "}${spanSentence(at.span.from, at.span.to, at.span.partial, "year")}`,
)
</script>

{#if at === null}
	<EmptyState title="No year to show" />
{:else if focus}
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
					<CashflowBar {focus} />
					<p class="text-xs text-success">
						<Money amount={focus.moneyIn} currency={focus.currency} compact /> in
					</p>
				</div>
			{/snippet}
		</FocusPoint>
		<p class="mt-2 text-sm text-muted-foreground">{line}</p>
	</div>
{/if}
