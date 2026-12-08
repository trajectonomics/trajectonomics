import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { withSession } from "../../sync/command-support"
import { approveHeld } from "../../sync/driver/approve"
import { cycleFields, cycleOutput } from "../../sync/output/cycle"

export const approve: Leaf = defineCommand({
	name: "approve",
	summary: "Apply the changes held for review, with no network",
	description:
		"Applies every held change, under the same write a pull uses. It reads the relay's keys and sends nothing.",
	positionals: [],
	input: z.strictObject({}),
	output: cycleOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync approve`,
			description: "Apply every held change and print what was written.",
		},
	],
	errorCodes: ["sync_not_set_up", "sync_keys_corrupt", "sync_busy", "sync_copy_failed"],
	run: (_input, ctx) =>
		withSession(ctx, async (session) => {
			const cycle = await approveHeld(session)
			return isAppError(cycle) ? cycle : ok(cycleFields(cycle))
		}),
})
