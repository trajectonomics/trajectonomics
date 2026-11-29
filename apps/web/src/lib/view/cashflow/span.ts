/**
 * One Reporting year or month of the CLI's tables (cli ADR-0086, web ADR 0036): its own span, lines and
 * section totals. Every figure is the CLI's string; the web adds no age and computes no amount.
 */
import type { ProjectionRun } from "../../contract"
import { formatMonth } from "../../format/date"
import type { CashflowLine, CashflowTotal } from "./cashflow"

/** One Reporting year (`2027`) or Reporting month (`2027-03`), in the CLI's order. */
export interface CashflowSpan {
	readonly key: string
	readonly year: number
	readonly month: string | null
	readonly from: string
	readonly to: string
	readonly partial: boolean
	readonly lines: readonly CashflowLine[]
	readonly totals: readonly CashflowTotal[]
}

type Table = ProjectionRun["tables"][number]
type SpanRow =
	| Extract<Table, { name: "cashflowYearTotals" }>["rows"][number]
	| Extract<Table, { name: "cashflowMonthTotals" }>["rows"][number]
type LineRow =
	| Extract<Table, { name: "cashflowYears" }>["rows"][number]
	| Extract<Table, { name: "cashflowMonths" }>["rows"][number]

interface Gathered {
	year: number
	month: string | null
	from: string
	to: string
	partial: boolean
	lines: CashflowLine[]
	totals: CashflowTotal[]
}

function lineOf(row: LineRow): CashflowLine {
	return {
		group: row.group,
		id: row.id,
		account: row.account,
		category: row.category,
		amount: row.amount,
		...(row.entry === undefined ? {} : { entry: row.entry }),
	}
}

/** A month row names its month; a year row is named by the year the CLI gives it. */
function keyOf(row: SpanRow | LineRow): string {
	return "month" in row ? row.month : String(row.year)
}

function collect(totals: readonly SpanRow[], lines: readonly LineRow[]): Map<string, Gathered> {
	const found = new Map<string, Gathered>()
	for (const row of totals) {
		const key = keyOf(row)
		let span = found.get(key)
		if (span === undefined) {
			span = {
				year: row.year,
				month: "month" in row ? row.month : null,
				from: row.from,
				to: row.to,
				partial: row.partial,
				lines: [],
				totals: [],
			}
			found.set(key, span)
		}
		span.totals.push({ total: row.total, amount: row.amount })
	}
	for (const row of lines) found.get(keyOf(row))?.lines.push(lineOf(row))
	return found
}

function spansOf(found: Map<string, Gathered>): CashflowSpan[] {
	return [...found].map(([key, span]) => ({ key, ...span }))
}

/** The Reporting years of a run, one per `cashflowYearTotals` year, with their `cashflowYears` lines. */
export function yearSpans(run: ProjectionRun): CashflowSpan[] {
	return spansOf(
		collect(
			run.tables.flatMap((table) => (table.name === "cashflowYearTotals" ? table.rows : [])),
			run.tables.flatMap((table) => (table.name === "cashflowYears" ? table.rows : [])),
		),
	)
}

/** The Reporting months of a run, one per `cashflowMonthTotals` month, with their `cashflowMonths` lines. */
export function monthSpans(run: ProjectionRun): CashflowSpan[] {
	return spansOf(
		collect(
			run.tables.flatMap((table) => (table.name === "cashflowMonthTotals" ? table.rows : [])),
			run.tables.flatMap((table) => (table.name === "cashflowMonths" ? table.rows : [])),
		),
	)
}

/**
 * A year's name: its number when years start in January, else the months its own span covers — a full year, a
 * year the plan cuts short, or one month alone. The number alone cannot say where a non-January year starts.
 */
export function yearName(span: CashflowSpan, yearStart: number): string {
	if (yearStart === 1) return String(span.year)
	const from = formatMonth(span.from)
	const to = formatMonth(span.to)
	return from === to ? from : `${from} to ${to}`
}
