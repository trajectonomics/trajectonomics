import { z } from "zod"
import {
	cashflowMonthRow,
	cashflowMonthTotalRow,
	cashflowMonthTransferRow,
	cashflowYearRow,
	cashflowYearTotalRow,
	cashflowYearTransferRow,
} from "./reporting-row-view"
import type {
	CashflowMonthRow,
	CashflowMonthTotalRow,
	CashflowMonthTransferRow,
	CashflowYearRow,
	CashflowYearTotalRow,
	CashflowYearTransferRow,
} from "./reporting-view"

/*
 * The six tables a Reporting year or month breakdown adds (cli ADR-0086): the lines, the nine section
 * totals and the transfers of `--breakdown-years` and `--breakdown-months`. Each table's name, count
 * and rows are the `cashflow`, `cashflowTotals` and `transfers` shapes of ADR-0058 and ADR-0070 over
 * another span.
 */

/** One table of a span kind: its name, its row count and its rows. */
export type ReportingTable<Name extends string, Row> = { name: Name; count: number; rows: Row[] }

/** The `cashflowYears` table: one row per Reporting year and line. */
export type CashflowYearsTable = ReportingTable<"cashflowYears", CashflowYearRow>
/** The `cashflowYearTotals` table: nine totals per Reporting year. */
export type CashflowYearTotalsTable = ReportingTable<"cashflowYearTotals", CashflowYearTotalRow>
/** The `cashflowYearTransfers` table: the transfers a Reporting year states. */
export type CashflowYearTransfersTable = ReportingTable<
	"cashflowYearTransfers",
	CashflowYearTransferRow
>
/** The `cashflowMonths` table: one row per Reporting month and line. */
export type CashflowMonthsTable = ReportingTable<"cashflowMonths", CashflowMonthRow>
/** The `cashflowMonthTotals` table: nine totals per Reporting month. */
export type CashflowMonthTotalsTable = ReportingTable<"cashflowMonthTotals", CashflowMonthTotalRow>
/** The `cashflowMonthTransfers` table: the transfers a Reporting month states. */
export type CashflowMonthTransfersTable = ReportingTable<
	"cashflowMonthTransfers",
	CashflowMonthTransferRow
>

/** One Reporting table: its name in the `tables` list, and the rows the engine's lines make. */
function tableOf<Name extends string, Row>(
	name: Name,
	what: string,
	row: z.ZodType<Row>,
): z.ZodType<ReportingTable<Name, Row>> {
	return z.strictObject({
		name: z.literal(name).describe(what),
		count: z.number().int().describe("The number of rows."),
		rows: z.array(row).describe(what),
	})
}

const YEAR = "present only with --breakdown-years"
const MONTHS = "present only with --breakdown-months"

/** The schema of the `cashflowYears` table. */
export const cashflowYearsTable: z.ZodType<CashflowYearsTable> = tableOf(
	"cashflowYears",
	`One row per Reporting year and line, in the engine's group order, ${YEAR}.`,
	cashflowYearRow,
)

/** The schema of the `cashflowYearTotals` table. */
export const cashflowYearTotalsTable: z.ZodType<CashflowYearTotalsTable> = tableOf(
	"cashflowYearTotals",
	`Nine rows per Reporting year, one per section in the order money in, tax, withdrawals, drawn, spending, saving, not funded, left over and unmet, ${YEAR}; zero is stated.`,
	cashflowYearTotalRow,
)

/** The schema of the `cashflowYearTransfers` table. */
export const cashflowYearTransfersTable: z.ZodType<CashflowYearTransfersTable> = tableOf(
	"cashflowYearTransfers",
	`What each transfer Flow moved between the plan's own Accounts in each Reporting year, ${YEAR} and a Scenario that declares a transfer Flow.`,
	cashflowYearTransferRow,
)

/** The schema of the `cashflowMonths` table. */
export const cashflowMonthsTable: z.ZodType<CashflowMonthsTable> = tableOf(
	"cashflowMonths",
	`One row per Reporting month and line, in the engine's group order, ${MONTHS}.`,
	cashflowMonthRow,
)

/** The schema of the `cashflowMonthTotals` table. */
export const cashflowMonthTotalsTable: z.ZodType<CashflowMonthTotalsTable> = tableOf(
	"cashflowMonthTotals",
	`Nine rows per Reporting month, one per section, ${MONTHS}; a month with no line states nine zeros.`,
	cashflowMonthTotalRow,
)

/** The schema of the `cashflowMonthTransfers` table. */
export const cashflowMonthTransfersTable: z.ZodType<CashflowMonthTransfersTable> = tableOf(
	"cashflowMonthTransfers",
	`What each transfer Flow moved between the plan's own Accounts in each Reporting month, ${MONTHS} and a Scenario that declares a transfer Flow.`,
	cashflowMonthTransferRow,
)
