import type { CashflowTotalRow } from "./cashflow"

/** One section total of a roll-up, with its span, as the CLI prints it. */
function totalRow(
	index: number,
	span: { from: string; to: string },
	total: CashflowTotalRow["total"],
	amount: string,
): CashflowTotalRow {
	return { index, from: span.from, to: span.to, total, amount }
}

const YEAR_ZERO = { from: "2026-10-31", to: "2027-10-30" }

/** Year zero's section totals, as the CLI states them: money in, tax, and the rest, in the CLI's order. */
export const YEAR_ZERO_TOTALS: CashflowTotalRow[] = [
	totalRow(0, YEAR_ZERO, "money in", "124500.00"),
	totalRow(0, YEAR_ZERO, "tax", "4200.00"),
	totalRow(0, YEAR_ZERO, "withdrawals", "3000.00"),
	totalRow(0, YEAR_ZERO, "drawn", "1500.00"),
	totalRow(0, YEAR_ZERO, "spending", "50700.00"),
	totalRow(0, YEAR_ZERO, "saving", "64800.00"),
	totalRow(0, YEAR_ZERO, "not funded", "19200.00"),
	totalRow(0, YEAR_ZERO, "left over", "4800.00"),
	totalRow(0, YEAR_ZERO, "unmet", "0.00"),
]

const YEAR_ONE = { from: "2027-10-31", to: "2028-10-30" }

export const YEAR_ONE_TOTALS: CashflowTotalRow[] = [
	totalRow(1, YEAR_ONE, "money in", "1000.00"),
	totalRow(1, YEAR_ONE, "tax", "0.00"),
	totalRow(1, YEAR_ONE, "spending", "1500.00"),
	totalRow(1, YEAR_ONE, "saving", "0.00"),
	totalRow(1, YEAR_ONE, "left over", "0.00"),
	totalRow(1, YEAR_ONE, "unmet", "500.00"),
]
