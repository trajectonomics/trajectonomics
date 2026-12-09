import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { withSession } from "../../sync/command-support"
import { inviteTo } from "../../sync/driver/invite-create"
import { inviteOutput } from "../../sync/output/sharing"

export const invite: Leaf = defineCommand({
	name: "invite",
	summary: "Make an invite link to a space this account owns or administers",
	description:
		"Makes a secret, records the invite in this account's personal space and registers it with the relay for seven days. The link names the space, its genesis, this account and the relay, and carries the secret in its fragment: share it once, with the person it is for. A household's default role is writer and a summary's is reader. Only an owner grants admin. The default history is all when this device holds every epoch's keys, and from-now otherwise.",
	positionals: [],
	input: z.strictObject({
		space: z.string().min(1).describe("The space's id, as sync spaces lists it."),
		role: z.enum(["admin", "writer", "reader"]).optional().describe("The role to offer."),
		history: z
			.enum(["all", "from-now"])
			.optional()
			.describe("all: the invitee sees the space's past. from-now: only what comes after."),
	}),
	output: inviteOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync invite --space 0123456789abcdef0123456789abcdef`,
			description: "Refuses a space id this device does not hold: exit 2, sync_no_such_space.",
		},
	],
	errorCodes: [
		"sync_no_such_space",
		"sync_space_deleted",
		"sync_not_allowed",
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
			const made = await inviteTo(session, {
				spaceId: input.space,
				...(input.role === undefined ? {} : { role: input.role }),
				...(input.history === undefined ? {} : { history: input.history }),
			})
			return isAppError(made) ? made : ok(made)
		}),
})
