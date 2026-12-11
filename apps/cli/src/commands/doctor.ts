import { z } from "zod"
import type { Leaf } from "../command"
import { defineCommand, ok } from "../command"
import { checkedAsOf } from "../date"
import { doctorOf } from "../doctor/check"
import { doctorOutput } from "../doctor/output"
import { isAppError } from "../errors"
import { PROGRAM_NAME } from "../program-name"
import { totalDisplay } from "../report/total-view"

export const doctor: Leaf = defineCommand({
	name: "doctor",
	summary: "Check the data directory, the database and the ledger before anything goes wrong",
	positionals: [],
	input: z.strictObject({
		asOf: z
			.string()
			.optional()
			.describe("Add the Trial Balance at this date, as YYYY-MM-DD; it needs a date to be stated."),
	}),
	output: doctorOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} doctor`,
			description: "Check the data directory and what it holds.",
		},
		{
			command: `${PROGRAM_NAME} doctor --as-of 2026-11-30 --json`,
			description: "Add the Trial Balance and describe every check.",
		},
	],
	// A check's findings are the result payload, printed whole (ADR-0038) — but the run exits 1
	// when any check failed so a caller gating on the exit code sees it (#1636); skipped checks
	// stay non-fatal. Only a bad --as-of is an input error envelope.
	errorCodes: ["AMOUNT_OVERFLOW", "default_home_refused", "INVALID_DATE"],
	render: {
		display: totalDisplay({
			total: "totals",
			error: "totalsError",
			figure: "none",
			within: "trialBalance",
		}),
	},
	run: (input, ctx) => {
		// The Trial Balance reads an As-of like every other dated command: a Buddhist year is an
		// input error here too, before the store is opened (ADR-0036).
		if (input.asOf !== undefined) {
			const asOf = checkedAsOf(input.asOf)
			if (isAppError(asOf)) return asOf
		}
		const result = doctorOf(ctx, input.asOf)
		return isAppError(result) ? result : ok(result, result.ok ? 0 : 1)
	},
})
