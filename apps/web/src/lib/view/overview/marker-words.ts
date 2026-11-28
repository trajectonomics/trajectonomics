/**
 * The words of the Overview marker (web ADR 0033): the compact label and the exact sentence a screen reader hears.
 * Pure, so the slider's `aria-valuetext`, its hover title and its visible label all come from one place.
 */
import { formatCompact, formatMoney, formatMonth, maskMoney } from "../../format"
import { monthsBetween } from "../viewing-date/month"
import type { ViewingRange } from "../viewing-date/range"
import type { NetWorthAt } from "../viewing-date/rows"
import { offsetWords } from "../viewing-date/words"

/** The compact label and the exact words a screen reader hears for one month of the line. */
export interface MarkerWords {
	readonly label: string
	readonly valueText: string
}

/** The figure a month states, as the CLI wrote it, in the run's currency. */
export function amountOf(at: NetWorthAt, currency: string): string | null {
	switch (at.kind) {
		case "future":
			return at.row.netWorth
		case "today":
		case "past": {
			if (!at.read.ok) return null
			const total = at.read.data.totals?.find((one) => one.currency === currency)
			return total?.amount ?? null
		}
		default:
			return null
	}
}

/** The compact label and the exact words a screen reader hears for one month of the line. */
export function markerWords(
	at: NetWorthAt,
	month: string,
	range: ViewingRange,
	currency: string,
	hidden: boolean,
): MarkerWords {
	const when = formatMonth(month)
	const offset = `${when}, ${offsetWords(monthsBetween(range.asOf, month))}, `
	if (at.kind === "ranOut") {
		return { label: `${when} · ran out`, valueText: `${offset}the plan has run out` }
	}
	const amount = amountOf(at, currency)
	if (amount === null) return { label: `${when} · no figure`, valueText: `${when}, no figure` }
	const figure = hidden ? "hidden" : `${formatMoney(amount)} ${currency}`
	const shown = hidden ? maskMoney(formatCompact(amount)) : formatCompact(amount)
	return { label: `${when} · ${shown}`, valueText: `${offset}net worth ${figure}` }
}
