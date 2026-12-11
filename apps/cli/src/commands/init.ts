import { z } from "zod"
import type { Leaf } from "../command"
import { defineCommand, ok } from "../command"
import { isAppError } from "../errors"
import { ACCOUNT_HINT, hintField } from "../hint"
import { PROGRAM_NAME } from "../program-name"
import { createLedger } from "../store/ledger-file"

export const init: Leaf = defineCommand({
	name: "init",
	summary: "Create an empty ledger; only restore may also create one",
	positionals: [],
	input: z.strictObject({}),
	output: z.strictObject({
		directory: z.string().describe("The data directory, created 0700."),
		database: z.string().describe("The path of traj.db, created 0600."),
		created: z.boolean().describe("True when this run created the database."),
		hint: z
			.string()
			.optional()
			.describe(
				"The commands that create the first account and record its opening balance, present only when this run created the ledger.",
			),
	}),
	examples: [
		{
			command: `${PROGRAM_NAME} init`,
			description: "Create ~/.traj/traj.db if it does not exist.",
		},
		{
			command: `TRAJ_HOME=~/traj-demo ${PROGRAM_NAME} init --json`,
			description: "Use another directory.",
		},
	],
	errorCodes: [
		"database_corrupt",
		"default_home_refused",
		"disk_full",
		"not_a_directory",
		"permission_denied",
	],
	run: (_input, ctx) => {
		const ledger = createLedger(ctx.env)
		if (isAppError(ledger)) return ledger
		return ok({ ...ledger, ...hintField(ledger.created ? ACCOUNT_HINT : undefined) })
	},
})
