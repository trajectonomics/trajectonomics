<script lang="ts">
import { formatMonth } from "../../lib/format/date"
import { spanFocusView } from "../../lib/view/cashflow/focus"
import type { MonthSlot } from "../../lib/view/cashflow/month-strip"
import type { CashflowSpan } from "../../lib/view/cashflow/span"
import FocusAnswer from "../ui/FocusAnswer.svelte"
import FocusPoint from "../ui/FocusPoint.svelte"
import Money from "../ui/Money.svelte"
import MonthStrip from "./MonthStrip.svelte"

interface Props {
	/** The shown Reporting month, for the focus answer. */
	span: CashflowSpan
	/** Its name, "Nov 2026". */
	name: string
	/** The twelve months of its Reporting year, on one scale. */
	slots: MonthSlot[]
	currency: string
	hidden: boolean
	/** Every stated month, in Reporting-year order, for the screen-reader table. */
	months: readonly CashflowSpan[]
}

let { span, name, slots, currency, hidden, months }: Props = $props()
const focus = $derived(spanFocusView(span, name, currency, hidden))
const stated = $derived(
	months.filter((one) => slots.some((slot) => slot.stated && slot.month === one.key)),
)

/** A total of the span, never added to another: an unstated total is zero. */
function amount(one: CashflowSpan, total: string): string {
	return one.totals.find((row) => row.total === total)?.amount ?? "0.00"
}
</script>

{#if focus}
	<FocusPoint label={focus.label} tone={focus.short ? "warn" : "plain"}>
		{#snippet visual(tone)}
			<div class="flex min-h-[200px] w-full flex-col justify-center gap-2">
				<div class="flex min-w-0 items-baseline justify-end gap-2">
					<FocusAnswer {tone}><Money
							amount={focus.answer}
							currency={focus.currency}
							compact
							hidden={hidden}
						/></FocusAnswer>
					<span class="text-sm text-muted-foreground">{focus.short ? "short" : "left over"}</span>
					<span class="text-sm text-muted-foreground">{name}</span>
				</div>
				<MonthStrip {slots} />
			</div>
		{/snippet}
		{#snippet sr()}
			<table>
				<caption>Each month of the year</caption>
				<thead>
					<tr>
						<th scope="col">Month</th>
						<th scope="col">Money in</th>
						<th scope="col">Left over</th>
						<th scope="col">Unmet</th>
					</tr>
				</thead>
				<tbody>
					{#each stated as one (one.key)}
						<tr>
							<th scope="row">{formatMonth(one.key)}</th>
							<td><Money amount={amount(one, "money in")} currency={currency} hidden={hidden} /></td>
							<td><Money amount={amount(one, "left over")} currency={currency} hidden={hidden} /></td>
							<td><Money amount={amount(one, "unmet")} currency={currency} hidden={hidden} /></td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/snippet}
	</FocusPoint>
{/if}
