import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { withSession } from "../../sync/command-support"
import { sharedOf } from "../../sync/driver/shared-list"
import { sharedOutput } from "../../sync/output/sharing-summaries"

export const shared: Leaf = defineCommand({
	name: "shared",
	summary: "List the summary spaces shared with this account, and what they hold",
	description:
		"Reads this device's tables and sends nothing: each summary space this account does not own, with its owner's name, this account's role, its plan summary, and its month summaries newest first. A summary record that fails validation is counted under invalid and not shown.",
	positionals: [],
	input: z.strictObject({}),
	output: sharedOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync shared --json`,
			description: "Lists no space on a device that no summary is shared with.",
		},
	],
	errorCodes: ["sync_not_set_up", "sync_keys_corrupt", "sync_keys_missing"],
	run: (_input, ctx) =>
		withSession(ctx, async (session) => {
			const rows = await sharedOf(session)
			return isAppError(rows) ? rows : ok({ shared: rows })
		}),
})
