import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { withSession } from "../../sync/command-support"
import { declineRequest } from "../../sync/driver/decline"
import { declineOutput } from "../../sync/output/sharing-people"

export const decline: Leaf = defineCommand({
	name: "decline",
	summary: "Decline a join request, and withdraw its invite",
	description:
		"Withdraws the invite from the relay and removes it from this account's personal space, so no other device finishes it. A request that was already withdrawn counts as declined.",
	positionals: ["inviteId"],
	input: z.strictObject({
		inviteId: z.string().min(1).describe("The invite's id, as sync requests lists it."),
	}),
	output: declineOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync decline 0123456789abcdef0123456789abcdef`,
			description: "Refuses an invite id this device does not hold: exit 2, sync_request_unknown.",
		},
	],
	errorCodes: [
		"sync_request_unknown",
		"sync_relay_unreachable",
		"sync_relay_refused",
		"sync_keys_corrupt",
		"sync_keys_missing",
		"sync_busy",
		"sync_push_conflict",
		"sync_resign_refused",
		"sync_missing_epoch_key",
		"sync_entry_refused",
		"sync_copy_failed",
		"sync_self_check_failed",
		"sync_not_set_up",
	],
	run: (input, ctx) =>
		withSession(ctx, async (session) => {
			const declined = await declineRequest(session, { inviteId: input.inviteId })
			return isAppError(declined) ? declined : ok(declined)
		}),
})
