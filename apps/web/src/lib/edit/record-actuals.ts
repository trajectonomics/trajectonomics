/**
 * The `record-actuals` Edit: one month's income and spending, stated in a batch to `traj tx import -`
 * ([ADR 0041](../../../docs/adr/0041-record-actuals-posts-a-months-income-and-spending-through-tx-import.md),
 * [ADR 0008](../../../docs/adr/0008-the-dashboard-edits-scenarios-through-traj-on-loopback.md)). The page sends
 * ids, a side and the amount as typed; the server builds the CSV and `traj` parses it and writes the batch in one
 * transaction ([ADR 0002](../../../docs/adr/0002-the-cli-is-the-only-source-of-figures.md)).
 */
import { z } from "zod"
import { isValidDate } from "../snapshot/dates"

/** The most entries one Edit may carry: a month's categories, well under the server's 1 MiB body cap. */
export const RECORD_ACTUALS_MAX_ENTRIES = 60

/** An account id as the ledger states it: a UUIDv7, with no room for a comma, a quote or a newline. */
const accountId = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)

/** A plain decimal as typed: no sign, no exponent, no leading zero and at most two places. */
const amount = z
	.string()
	.regex(/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/)
	// A string test, never arithmetic: zero writes no transaction.
	.refine((text) => /[1-9]/.test(text), { message: "zero amount" })

/** A date as `traj` takes it, one that exists on the calendar; the server also bounds it to the As-of month. */
const actualDate = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.refine(isValidDate, { message: "not a date" })

/** Whether a typed amount follows the rule `traj` reads, as a string test and never arithmetic. */
export const isActualAmount = (text: string): boolean => amount.safeParse(text).success

/** One category's actual for the month, with the side it sits on in the ledger. */
export const actualEntry = z.strictObject({
	account: accountId,
	side: z.enum(["income", "expense"]),
	amount,
})

/** The Edit, strict and bounded: no note, and no category named twice. */
export const recordActualsSchema = z.strictObject({
	kind: z.literal("record-actuals"),
	against: accountId,
	date: actualDate,
	entries: z
		.array(actualEntry)
		.min(1)
		.max(RECORD_ACTUALS_MAX_ENTRIES)
		.refine((entries) => new Set(entries.map((entry) => entry.account)).size === entries.length, {
			message: "duplicate account",
		}),
	// A preview runs the dry run only and answers its result: nothing is written, and no Snapshot is read again.
	preview: z.literal(true).optional(),
})
export type RecordActualsEdit = z.infer<typeof recordActualsSchema>

/** The one memo a recorded actual carries, so the CSV needs no quoting. */
export const ACTUALS_MEMO = "Recorded in Check in"

/** The one CSV header `traj tx import` reads, as its own command states it. */
const CSV_HEADER = "date,from,to,amount,memo,external_ref,project"

/**
 * The CSV a whole Edit writes, in entry order. Pure: every field is validated, so none is quoted.
 * `month` is the date's own `YYYY-MM`, which the server has bounded to the As-of month; it keys each row.
 */
export function actualsCsv(edit: RecordActualsEdit, month: string): string {
	const rows = edit.entries.map((entry) => {
		const from = entry.side === "income" ? entry.account : edit.against
		const to = entry.side === "income" ? edit.against : entry.account
		const externalRef = `dashboard:actuals:${month}:${entry.account}`
		return `${edit.date},${from},${to},${entry.amount},${ACTUALS_MEMO},${externalRef},`
	})
	return `${[CSV_HEADER, ...rows].join("\n")}\n`
}
