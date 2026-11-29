import { z } from "zod"
import { integer } from "./integer"
import {
	cashflowMonthsRow,
	cashflowMonthTotalsRow,
	cashflowMonthTransfersRow,
	cashflowYearsRow,
	cashflowYearTotalsRow,
	cashflowYearTransfersRow,
} from "./projection-reporting"

/** The six Reporting tables of cli ADR-0086, in the order `projection run` states them. */
export const reportingTableOptions = [
	z.strictObject({
		name: z.literal("cashflowYears"),
		count: integer,
		rows: z.array(cashflowYearsRow),
	}),
	z.strictObject({
		name: z.literal("cashflowYearTotals"),
		count: integer,
		rows: z.array(cashflowYearTotalsRow),
	}),
	z.strictObject({
		name: z.literal("cashflowYearTransfers"),
		count: integer,
		rows: z.array(cashflowYearTransfersRow),
	}),
	z.strictObject({
		name: z.literal("cashflowMonths"),
		count: integer,
		rows: z.array(cashflowMonthsRow),
	}),
	z.strictObject({
		name: z.literal("cashflowMonthTotals"),
		count: integer,
		rows: z.array(cashflowMonthTotalsRow),
	}),
	z.strictObject({
		name: z.literal("cashflowMonthTransfers"),
		count: integer,
		rows: z.array(cashflowMonthTransfersRow),
	}),
] as const
