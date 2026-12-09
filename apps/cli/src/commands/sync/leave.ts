import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { withSession } from "../../sync/command-support"
import { leaveSpace } from "../../sync/driver/member-leave"
import { leaveOutput } from "../../sync/output/member-leave"

export const leave: Leaf = defineCommand({
	name: "leave",
	summary: "Leave a space, sending this device's edits first and moving the ledger home",
	description:
		"Posts a leave entry to the space's membership log, detaches the space on this device and, when the space held the ledger, moves every ledger row back to the personal space and pushes them there. The owner cannot leave: ownership must pass to another member first. To remove someone else, use sync remove.",
	positionals: [],
	input: z.strictObject({
		space: z.string().min(1).describe("The space's id, as sync spaces lists it."),
	}),
	output: leaveOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync leave --space 0123456789abcdef0123456789abcdef --json`,
			description: "Refuses a space id this device does not hold: exit 2, sync_no_such_space.",
		},
	],
	errorCodes: [
		"sync_not_set_up",
		"sync_no_such_space",
		"sync_personal_space",
		"sync_no_such_member",
		"sync_owner_cannot_leave",
		"sync_not_allowed",
		"sync_missing_epoch_key",
		"sync_entry_refused",
		"sync_relay_unreachable",
		"sync_relay_refused",
		"sync_relay_restoring",
		"sync_keys_corrupt",
		"sync_keys_missing",
		"sync_busy",
		"sync_push_conflict",
		"sync_resign_refused",
		"sync_copy_failed",
		"sync_self_check_failed",
	],
	run: (input, ctx) =>
		withSession(ctx, async (session) => {
			const left = await leaveSpace(session, input.space)
			return isAppError(left) ? left : ok(left)
		}),
})
