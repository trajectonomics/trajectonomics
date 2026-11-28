import type { ReportTable } from "./table"
import { build, type Rows } from "./table-fields"
import { lineSpecs, monthSpecs, totalSpecs, transferSpecs } from "./table-reporting"

type MonthLine = Rows<"cashflowMonths">[number]
type MonthTotal = Rows<"cashflowMonthTotals">[number]
type MonthTransfer = Rows<"cashflowMonthTransfers">[number]

export function cashflowMonths(rows: Rows<"cashflowMonths">): ReportTable {
	return build(
		"cashflowMonths",
		"Cash flow by month, first year",
		[...monthSpecs<MonthLine>(), ...lineSpecs(rows)],
		rows,
	)
}

export function cashflowMonthTotals(rows: Rows<"cashflowMonthTotals">): ReportTable {
	return build(
		"cashflowMonthTotals",
		"Month totals, first year",
		[...monthSpecs<MonthTotal>(), ...totalSpecs<MonthTotal>()],
		rows,
	)
}

export function cashflowMonthTransfers(rows: Rows<"cashflowMonthTransfers">): ReportTable {
	return build(
		"cashflowMonthTransfers",
		"Month transfers, first year",
		[...monthSpecs<MonthTransfer>(), ...transferSpecs<MonthTransfer>()],
		rows,
	)
}
