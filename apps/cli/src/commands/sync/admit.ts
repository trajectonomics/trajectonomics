import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { withSession } from "../../sync/command-support"
import { admitRequest } from "../../sync/driver/admit"
import { admitOutput } from "../../sync/output/sharing-people"

export const admit: Leaf = defineCommand({
	name: "admit",
	summary: "Admit a join request, once its safety code matches the invitee's",
	description:
		"Adds the invitee to the space with the role and history this device's invite gave, and writes the invitee's name into the space. The safety code must be the one the invitee reads out: its digits must match, or nothing is written. An invite is used once.",
	positionals: ["inviteId"],
	input: z.strictObject({
		inviteId: z.string().min(1).describe("The invite's id, as sync requests lists it."),
		code: z.string().min(1).describe("The safety code the invitee reads out."),
	}),
	output: admitOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync admit 0123456789abcdef0123456789abcdef --code 000000`,
			description: "Refuses an invite id that no request answers to: exit 2, sync_request_unknown.",
		},
	],
	errorCodes: [
		"sync_request_unknown",
		"sync_invite_expired",
		"sync_space_deleted",
		"sync_not_allowed",
		"sync_request_invalid",
		"sync_code_mismatch",
		"sync_entry_refused",
		"sync_relay_unreachable",
		"sync_relay_refused",
		"sync_keys_corrupt",
		"sync_keys_missing",
		"sync_busy",
		"sync_push_conflict",
		"sync_resign_refused",
		"sync_missing_epoch_key",
		"sync_copy_failed",
		"sync_self_check_failed",
		"sync_not_set_up",
	],
	run: (input, ctx) =>
		withSession(ctx, async (session) => {
			const admitted = await admitRequest(session, { inviteId: input.inviteId, code: input.code })
			return isAppError(admitted) ? admitted : ok(admitted)
		}),
})
