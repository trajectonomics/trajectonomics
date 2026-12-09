import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { withSession } from "../../sync/command-support"
import { reportUntoldDeleted } from "../../sync/driver/deleted-told"
import { pushLeaf } from "../../sync/driver/push"
import { cycleFields } from "../../sync/output/cycle"
import { pushOutput } from "../../sync/output/cycle-push"
import { deletedBlocks } from "../../sync/output/render"

export const push: Leaf = defineCommand({
	name: "push",
	summary: "Send this device's edits to the relay, then pull the relay's answer",
	description:
		"Records local edits, pulls, pushes every record with an unpushed edit, and pulls again. A stale answer pulls, merges and pushes again, at most three rounds. It uses the relay the keys file stores.",
	positionals: [],
	input: z.strictObject({}),
	output: pushOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync push`,
			description: "Push this device's edits, then print how many records went and the last cycle.",
		},
	],
	errorCodes: [
		"sync_not_set_up",
		"sync_keys_corrupt",
		"sync_keys_missing",
		"sync_self_check_failed",
		"sync_relay_unreachable",
		"sync_relay_refused",
		"sync_relay_restoring",
		"sync_push_conflict",
		"sync_resign_refused",
		"sync_entry_refused",
		"sync_missing_epoch_key",
		"sync_busy",
		"sync_copy_failed",
	],
	render: { blocks: deletedBlocks },
	run: (_input, ctx) =>
		withSession(ctx, async (session) => {
			const pushed = await pushLeaf(session)
			if (isAppError(pushed)) return pushed
			const deleted = await reportUntoldDeleted(session)
			if (isAppError(deleted)) return deleted
			return ok({
				pushed: pushed.pushed,
				rounds: pushed.rounds,
				duties: {
					resigned: pushed.duties.resigned.map((duty) => ({ ...duty })),
					rotated: pushed.duties.rotated.map((duty) => ({ ...duty })),
					summaries: pushed.duties.summaries.map((duty) => ({ ...duty })),
				},
				...cycleFields(pushed.cycle, deleted),
			})
		}),
})
