/**
 * The Check in picture's one line: a year of month-ends, today, and a year of the plan.
 * Pure: every figure stays the CLI's decimal string, and a number is made only to place a mark.
 */
import { toChartNumber } from "../../chart"
import type { NetWorth, Read, Snapshot } from "../../contract"
import { formatDate, formatMoney, formatMonth, maskMoney } from "../../format"
import { monthlyRowsOf } from "../projection/annual"

const YEAR = 12

/** One mark on the picture. `y` is only a position; null leaves a gap where a Read failed. */
export interface LinePoint {
	readonly date: string
	readonly amount: string
	readonly y: number | null
}

/** The whole line, with today's figure on the join between history and the plan. */
export interface CheckInLine {
	readonly currency: string
	readonly today: { readonly date: string; readonly amount: string }
	/** The latest month-ends before the As-of, oldest first. */
	readonly past: readonly LinePoint[]
	/** The plan's monthly rows after the As-of, in order. */
	readonly plan: readonly LinePoint[]
	/** The month named at the dashed end, such as "Oct 2027"; null with no plan part. */
	readonly planName: string | null
}

/** One history month-end in today's currency, or a gap when the Read or its total is missing. */
function monthEnd(read: Read<NetWorth> | undefined, date: string, currency: string): LinePoint {
	if (read === undefined || !read.ok || read.data.totals === null)
		return { date, amount: "", y: null }
	const total = read.data.totals.find((one) => one.currency === currency)
	if (total === undefined) return { date, amount: "", y: null }
	return { date, amount: total.amount, y: toChartNumber(total.amount) }
}

/** The twelve latest month-ends before the As-of, oldest first. */
function historyLine(snapshot: Snapshot, asOf: string, currency: string): LinePoint[] {
	const past: LinePoint[] = []
	for (let index = 0; index < snapshot.params.historyDates.length; index++) {
		const date = snapshot.params.historyDates[index]
		if (date === undefined || date >= asOf) continue
		past.push(monthEnd(snapshot.reads.netWorthHistory[index], date, currency))
		if (past.length > YEAR) past.shift()
	}
	return past
}

/** The plan's first twelve rows after the As-of, only when its Read and currency agree with today's. */
function planLine(
	snapshot: Snapshot,
	plan: string | null,
	asOf: string,
	currency: string,
): LinePoint[] {
	const monthly = plan === null ? undefined : snapshot.reads.monthly[plan]
	if (monthly?.ok !== true || monthly.data.currency !== currency) return []
	const points: LinePoint[] = []
	for (const row of monthlyRowsOf(monthly.data) ?? []) {
		if (row.date <= asOf) continue
		points.push({ date: row.date, amount: row.netWorth, y: toChartNumber(row.netWorth) })
		if (points.length === YEAR) break
	}
	return points
}

/** The line a Check in opens on: null when today's net worth Read failed or states no total. */
export function checkInLine(snapshot: Snapshot, plan: string | null): CheckInLine | null {
	const read = snapshot.reads.netWorth
	if (!read.ok) return null
	const total = read.data.totals?.[0]
	if (total === undefined) return null
	const asOf = snapshot.params.asOf
	const past = historyLine(snapshot, asOf, total.currency)
	const planPoints = planLine(snapshot, plan, asOf, total.currency)
	const end = planPoints.at(-1)
	return {
		currency: total.currency,
		today: { date: asOf, amount: total.amount },
		past,
		plan: planPoints,
		planName: end === undefined ? null : formatMonth(end.date),
	}
}

/** The whole answer in words: today, the month before it, and where the plan ends. Hidden figures are masked. */
export function checkInLabel(line: CheckInLine, hidden: boolean): string {
	const exact = (amount: string): string => {
		const shown = formatMoney(amount)
		return hidden ? maskMoney(shown) : shown
	}
	const words = [
		`Net worth ${exact(line.today.amount)} ${line.currency} as of ${formatDate(line.today.date)}.`,
	]
	const last = [...line.past].reverse().find((point) => point.y !== null)
	if (last !== undefined)
		words.push(`On ${formatDate(last.date)} it was ${exact(last.amount)} ${line.currency}.`)
	const end = line.plan.at(-1)
	if (end !== undefined && line.planName !== null)
		words.push(
			`Your plan expects ${exact(end.amount)} ${line.currency} on ${formatDate(end.date)}.`,
		)
	return words.join(" ")
}
