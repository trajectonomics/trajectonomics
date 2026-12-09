import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { withSession } from "../../sync/command-support"
import { removeMember } from "../../sync/driver/member-remove"
import { removeOutput } from "../../sync/output/member-remove"

export const remove: Leaf = defineCommand({
	name: "remove",
	summary: "Remove a member from a space, and re-sign what they wrote",
	description:
		"Posts a remove entry to the space's membership log, then re-signs the removed member's changes under the new epoch with that entry as their cause, so the space stays readable without them. With --dry-run, it only lists what the re-sign would vouch for: it posts no entry and pushes nothing. To leave a space yourself, use sync leave.",
	positionals: [],
	input: z.strictObject({
		space: z.string().min(1).describe("The space's id, as sync spaces lists it."),
		member: z.string().min(1).describe("The account id to remove, as sync members lists it."),
		dryRun: z
			.boolean()
			.optional()
			.describe("Report what the re-sign would vouch for; post no entry and push nothing."),
	}),
	output: removeOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync remove --space 0123456789abcdef0123456789abcdef --member acct-1 --json`,
			description: "Refuses a space id this device does not hold: exit 2, sync_no_such_space.",
		},
	],
	errorCodes: [
		"sync_not_set_up",
		"sync_no_such_space",
		"sync_personal_space",
		"sync_space_deleted",
		"invalid_input",
		"sync_no_such_member",
		"sync_not_allowed",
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
			const removed = await removeMember(session, {
				spaceId: input.space,
				accountId: input.member,
				dryRun: input.dryRun === true,
			})
			return isAppError(removed) ? removed : ok(removed)
		}),
})
