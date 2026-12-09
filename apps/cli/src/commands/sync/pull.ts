import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { withSession } from "../../sync/command-support"
import { pullCycle } from "../../sync/driver/cycle"
import { reportUntoldDeleted } from "../../sync/driver/deleted-told"
import { cycleFields, pullOutput } from "../../sync/output/cycle"
import { deletedBlocks, disagreeBlocks } from "../../sync/output/render"

export const pull: Leaf = defineCommand({
	name: "pull",
	summary: "Pull the changes from the relay and write them into the ledger",
	description:
		"Records local edits, pulls until the relay says there is no more, and writes what changed into the ledger. It uses the relay the keys file stores.",
	positionals: [],
	input: z.strictObject({}),
	output: pullOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync pull`,
			description: "Pull from the relay, write what changed and print the cycle.",
		},
	],
	errorCodes: [
		"sync_not_set_up",
		"sync_keys_corrupt",
		"sync_relay_unreachable",
		"sync_relay_refused",
		"sync_relay_restoring",
		"sync_busy",
		"sync_copy_failed",
	],
	render: { blocks: (data) => [...disagreeBlocks(data), ...deletedBlocks(data)] },
	run: (_input, ctx) =>
		withSession(ctx, async (session) => {
			const cycle = await pullCycle(session)
			if (isAppError(cycle)) return cycle
			const deleted = await reportUntoldDeleted(session)
			if (isAppError(deleted)) return deleted
			return ok({
				...cycleFields(cycle, deleted),
				disagree: [...(cycle.comparison?.disagree ?? [])],
			})
		}),
})
