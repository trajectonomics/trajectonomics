import { z } from "zod"
import { dateString } from "./date"
import { integer } from "./integer"
import { money } from "./money"

/*
 * The six tables `traj projection run` adds with `--breakdown-years` and `--breakdown-months` (cli
 * ADR 0086, web ADR 0036). Every field is the CLI's: a Reporting span, then the line, total or
 * transfer fields of the cashflow tables over that span. Each row is strict, so a field the CLI
 * does not state fails the contract.
 */

/** The span every Reporting row states: its year, the days it covers and whether they are cut. */
const span = {
	year: integer,
	from: dateString,
	to: dateString,
	partial: z.boolean(),
}

/** A Reporting month also names the calendar month inside its Reporting year, as `YYYY-MM`. */
/** A row's month, as the CLI names it: `YYYY-MM`. */
const month = { month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "a YYYY-MM month") }

/** The line fields of `cashflowYears` and `cashflowMonths`, as `cashflow` names them. */
const line = {
	group: z.enum([
		"income",
		"payout",
		"prepaid",
		"settlement",
		"expense",
		"category",
		"contribution",
		"unfunded",
		"employer",
		"withdrawal",
		"drawn",
		"surplus",
		"unmet",
	]),
	id: z.string().nullable(),
	account: z.string().nullable(),
	category: z.string().nullable(),
	amount: money,
	// Present only when the list declares a Reserve floor (cli ADR-0070).
	entry: integer.optional(),
}

/** The section total fields of `cashflowYearTotals` and `cashflowMonthTotals`. */
const total = {
	total: z.enum([
		"money in",
		"tax",
		"withdrawals",
		"drawn",
		"spending",
		"saving",
		"not funded",
		"left over",
		"unmet",
	]),
	amount: money,
}

/** The transfer fields of `cashflowYearTransfers` and `cashflowMonthTransfers`. */
const transfer = {
	flow: z.string(),
	source: z.string(),
	target: z.string(),
	amount: money,
	unmoved: money,
}

export const cashflowYearsRow = z.strictObject({ ...span, ...line })
export const cashflowYearTotalsRow = z.strictObject({ ...span, ...total })
export const cashflowYearTransfersRow = z.strictObject({ ...span, ...transfer })
export const cashflowMonthsRow = z.strictObject({ ...span, ...month, ...line })
export const cashflowMonthTotalsRow = z.strictObject({ ...span, ...month, ...total })
export const cashflowMonthTransfersRow = z.strictObject({ ...span, ...month, ...transfer })
