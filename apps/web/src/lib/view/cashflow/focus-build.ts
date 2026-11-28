import { shares, toChartNumber } from "../../chart"
import { formatCompact } from "../../format"
import { isZeroAmount } from "../compare/cell"
import type { CashflowTotal } from "./cashflow"
import type { CashflowFocus, CashflowFocusSegment } from "./focus"

/** The parts of a roll-up or a Reporting span the focus needs: only its CLI totals. */
interface TotalsHolder {
	readonly totals: readonly CashflowTotal[]
}

/** The uses the focus bar draws, in the order a person reads them. */
const USES = ["tax", "spending", "saving", "left over"] as const

/** The width, in px, of the narrowest bar a name under it has to fit: a phone's visual. */
const NARROW_BAR = 300

/** About one character of a `text-xs` name, in px. */
const CHARACTER = 6.5

/** The name under a segment, or null when the segment is narrower than the name would be on a phone. */
function labelOf(name: string, share: number): string | null {
	return share * NARROW_BAR >= name.length * CHARACTER ? name : null
}

/** One total of the holder by the CLI's name for it, or null when the span states no such row. */
function amountOf(holder: TotalsHolder, total: string): string | null {
	return holder.totals.find((row) => row.total === total)?.amount ?? null
}

/** The heading: the amount and its mark, then where the money came from. Hide amounts hides both figures, never the mark. */
function labelOfFocus(
	name: string,
	answer: string,
	moneyIn: string,
	currency: string,
	short: boolean,
	hidden: boolean,
): string {
	const question = `Where does your money go in ${name}?`
	const mark = short ? "short" : "left over"
	if (hidden) {
		return `${question} The amount is hidden, and it is ${mark}. From an amount that is hidden coming in.`
	}
	return `${question} ${formatCompact(answer)} ${currency} ${mark}. From ${formatCompact(moneyIn)} ${currency} coming in.`
}

/** The four uses in the CLI's names, or null when the holder states no total for one of them. */
function usesOf(holder: TotalsHolder): { readonly name: string; readonly amount: string }[] | null {
	const uses: { readonly name: string; readonly amount: string }[] = []
	for (const name of USES) {
		const amount = amountOf(holder, name)
		if (amount === null) return null
		uses.push({ name, amount })
	}
	return uses
}

/** The short span's two parts: the money that came in, then the part it fell short by. */
function shortBarOf(
	moneyIn: string,
	unmet: string,
): { readonly moneyIn: number; readonly unmet: number } | null {
	const came = Math.max(0, toChartNumber(moneyIn))
	const short = Math.max(0, toChartNumber(unmet))
	const total = came + short
	if (total === 0) return null
	return { moneyIn: came / total, unmet: short / total }
}

/**
 * The shared focus of a roll-up or a Reporting span. Null when it states no money in or use total, which
 * is the page's own empty state rather than an answer. Every figure is the CLI's string; the bar's widths
 * are those strings placed for drawing only (web ADR 0002).
 */
export function buildFocus(
	holder: TotalsHolder,
	name: string,
	currency: string,
	hidden: boolean,
): Omit<CashflowFocus, "year"> | null {
	const moneyIn = amountOf(holder, "money in")
	const unmet = amountOf(holder, "unmet")
	const uses = usesOf(holder)
	if (moneyIn === null || uses === null) return null
	const shortAmount = unmet !== null && !isZeroAmount(unmet) ? unmet : null
	const leftOver = uses.at(-1)?.amount
	if (leftOver === undefined) return null
	const answer = shortAmount ?? leftOver
	const widths = shares(uses.map((use) => Math.max(0, toChartNumber(use.amount))))
	const segments: CashflowFocusSegment[] = uses.map((use, index) => ({
		key: use.name,
		name: use.name,
		share: widths[index] ?? 0,
		accent: use.name === "left over",
		label: labelOf(use.name, widths[index] ?? 0),
	}))
	return {
		label: labelOfFocus(name, answer, moneyIn, currency, shortAmount !== null, hidden),
		currency,
		moneyIn,
		answer,
		short: shortAmount !== null,
		segments: shortAmount === null ? segments : [],
		shortBar: shortAmount === null ? null : shortBarOf(moneyIn, shortAmount),
		emptyBar: shortAmount === null && segments.every((segment) => segment.share === 0),
	}
}
