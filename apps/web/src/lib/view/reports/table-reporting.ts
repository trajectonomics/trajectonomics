import type { ReportTable } from "./table"
import { build, figure, optional, type Rows, type Spec, text } from "./table-fields"

export type Span = { year: number; from: string; to: string; partial: boolean }
export type MonthSpan = Span & { month: string }
export type Line = {
	group: string
	id: string | null
	account: string | null
	category: string | null
	amount: string
	entry?: number | undefined
}
export type Total = { total: string; amount: string }
export type Transfer = {
	flow: string
	source: string
	target: string
	amount: string
	unmoved: string
}

export function spanSpecs<Row extends Span>(): Spec<Row>[] {
	return [
		figure("year", (r: Row) => r.year),
		text("from", (r: Row) => r.from),
		text("to", (r: Row) => r.to),
		text("partial", (r: Row) => String(r.partial)),
	]
}

export function monthSpecs<Row extends MonthSpan>(): Spec<Row>[] {
	return [
		figure("year", (r: Row) => r.year),
		text("month", (r: Row) => r.month),
		text("from", (r: Row) => r.from),
		text("to", (r: Row) => r.to),
		text("partial", (r: Row) => String(r.partial)),
	]
}

export function lineSpecs<Row extends Line>(rows: readonly Row[]): Spec<Row>[] {
	return [
		text("group", (r: Row) => r.group),
		text("id", (r: Row) => r.id),
		text("account", (r: Row) => r.account),
		text("category", (r: Row) => r.category),
		...optional(
			rows,
			text("entry", (r: Row) => (r.entry === undefined ? undefined : String(r.entry))),
		),
		figure("amount", (r: Row) => r.amount),
	]
}

export function totalSpecs<Row extends Total>(): Spec<Row>[] {
	return [text("total", (r: Row) => r.total), figure("amount", (r: Row) => r.amount)]
}

export function transferSpecs<Row extends Transfer>(): Spec<Row>[] {
	return [
		text("flow", (r: Row) => r.flow),
		text("source", (r: Row) => r.source),
		text("target", (r: Row) => r.target),
		figure("amount", (r: Row) => r.amount),
		figure("unmoved", (r: Row) => r.unmoved),
	]
}

type YearLine = Rows<"cashflowYears">[number]
type YearTotal = Rows<"cashflowYearTotals">[number]
type YearTransfer = Rows<"cashflowYearTransfers">[number]

export function cashflowYears(rows: Rows<"cashflowYears">): ReportTable {
	return build(
		"cashflowYears",
		"Cash flow by calendar year",
		[...spanSpecs<YearLine>(), ...lineSpecs(rows)],
		rows,
	)
}

export function cashflowYearTotals(rows: Rows<"cashflowYearTotals">): ReportTable {
	return build(
		"cashflowYearTotals",
		"Calendar year totals",
		[...spanSpecs<YearTotal>(), ...totalSpecs<YearTotal>()],
		rows,
	)
}

export function cashflowYearTransfers(rows: Rows<"cashflowYearTransfers">): ReportTable {
	return build(
		"cashflowYearTransfers",
		"Calendar year transfers",
		[...spanSpecs<YearTransfer>(), ...transferSpecs<YearTransfer>()],
		rows,
	)
}
