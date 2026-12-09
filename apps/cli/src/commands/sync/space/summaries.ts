import { z } from "zod"
import type { Leaf } from "../../../command"
import { defineCommand, ok } from "../../../command"
import { isAppError } from "../../../errors"
import { PROGRAM_NAME } from "../../../program-name"
import { withSession } from "../../../sync/command-support"
import { setSpaceSummaries } from "../../../sync/driver/space-summaries"
import { spaceSummariesOutput } from "../../../sync/output/sharing-summaries"

export const summaries: Leaf = defineCommand({
	name: "summaries",
	summary: "Choose which summary types a summary space shares",
	description:
		"Sets a summary space's switched-on summaries: repeat --summary for each type, or give --none to switch every one off. Only the space's owner may. Switching a type off tombstones the space's live records of it in the same run; the push then writes the plan summary when it was switched on.",
	positionals: [],
	input: z.strictObject({
		space: z.string().min(1).describe("The summary space's id, as sync spaces lists it."),
		summary: z
			.array(z.enum(["openjot.month-summary", "openretire.plan-summary"]))
			.default([])
			.describe("A summary type to switch on. Repeat it."),
		none: z
			.boolean()
			.default(false)
			.describe("Switch every summary off. Give this or --summary, not both."),
	}),
	output: spaceSummariesOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync space summaries --space 0123456789abcdef0123456789abcdef --none --json`,
			description: "Refuses a space id this device does not hold: exit 2, sync_no_such_space.",
		},
	],
	errorCodes: [
		"sync_not_set_up",
		"sync_no_such_space",
		"sync_not_a_summary_space",
		"sync_not_allowed",
		"invalid_input",
		"sync_missing_epoch_key",
		"sync_entry_refused",
		"sync_resign_refused",
		"sync_relay_unreachable",
		"sync_relay_refused",
		"sync_relay_restoring",
		"sync_keys_corrupt",
		"sync_keys_missing",
		"sync_busy",
		"sync_push_conflict",
		"sync_copy_failed",
		"sync_self_check_failed",
	],
	run: (input, ctx) =>
		withSession(ctx, async (session) => {
			const set = await setSpaceSummaries(session, {
				spaceId: input.space,
				summaries: [...input.summary],
				none: input.none,
			})
			return isAppError(set) ? set : ok(set)
		}),
})
