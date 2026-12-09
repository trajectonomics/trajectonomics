import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { withSession } from "../../sync/command-support"
import { acceptSpace } from "../../sync/driver/accept"
import { acceptOutput } from "../../sync/output/sharing-people"

export const accept: Leaf = defineCommand({
	name: "accept",
	summary: "Confirm a space you were admitted to, once its safety code matches",
	description:
		"Checks the space's log against the invite link you used, reads its name and kind, and checks the inviter's safety code, which you read from their device. Then it records the space as yours. A household writer joins with an empty ledger: the ledger moves into the household and takes its records. Nothing is written until the code matches.",
	positionals: ["spaceId"],
	input: z.strictObject({
		spaceId: z.string().min(1).describe("The space's id, as sync spaces lists it while it waits."),
		code: z.string().min(1).describe("The inviter's safety code, as their device shows it."),
	}),
	output: acceptOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync accept 0123456789abcdef0123456789abcdef --code 000000`,
			description:
				"Refuses a space this device holds no join request for: exit 2, sync_join_unknown.",
		},
	],
	errorCodes: [
		"sync_space_deleted",
		"sync_join_unknown",
		"sync_not_admitted",
		"sync_space_untrusted",
		"sync_code_mismatch",
		"sync_space_unreadable",
		"sync_missing_epoch_key",
		"sync_already_in_household",
		"sync_join_needs_empty_ledger",
		"sync_relay_unreachable",
		"sync_relay_refused",
		"sync_keys_corrupt",
		"sync_keys_missing",
		"sync_busy",
		"sync_push_conflict",
		"sync_resign_refused",
		"sync_entry_refused",
		"sync_copy_failed",
		"sync_self_check_failed",
		"sync_not_set_up",
	],
	run: (input, ctx) =>
		withSession(ctx, async (session) => {
			const accepted = await acceptSpace(session, { spaceId: input.spaceId, code: input.code })
			return isAppError(accepted) ? accepted : ok(accepted)
		}),
})
