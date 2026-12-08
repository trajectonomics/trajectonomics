import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { fail, isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { ambientOf, readSecret, tokenOf } from "../../sync/command-support"
import { joinSync } from "../../sync/driver/join"
import { cycleFields } from "../../sync/output/cycle"
import { joinOutput } from "../../sync/output/keys"
import { relayOriginFrom } from "../../sync/relay/origin"
import { withStoreAsync } from "../../with-store"

export const join: Leaf = defineCommand({
	name: "join",
	summary: "Add this device to the account's sync space, and pull it into an empty ledger",
	description:
		"Fetches the account's key bundle, unlocks it with the sync password (or the recovery key with --recovery), and pulls the personal space into this ledger. The ledger must hold no rows beyond the personal entity. The secret is read from stdin, one line.",
	positionals: [],
	input: z.strictObject({
		relay: z
			.string()
			.optional()
			.describe("The relay origin. Defaults to TRAJ_SYNC_URL, then the hosted relay."),
		recovery: z
			.boolean()
			.optional()
			.describe("Read the account's recovery key from stdin, not the sync password."),
	}),
	output: joinOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync join`,
			description:
				"Read the sync password from stdin, add this device and pull the space into the empty ledger.",
		},
	],
	errorCodes: [
		"sync_bad_relay_url",
		"sync_password_wrong",
		"sync_recovery_wrong",
		"sync_already_set_up",
		"sync_already_set_up_elsewhere",
		"sync_join_needs_empty_ledger",
		"sync_no_account",
		"sync_relay_restoring",
		"sync_relay_unreachable",
		"sync_relay_refused",
		"sync_keys_corrupt",
		"sync_keys_missing",
		"sync_space_untrusted",
		"sync_self_check_failed",
		"sync_busy",
		"sync_copy_failed",
	],
	run: async (input, ctx) => {
		const origin = relayOriginFrom({ flag: input.relay, env: ctx.env })
		if (isAppError(origin)) return origin
		const recovery = input.recovery === true
		const secret = await readSecret(ctx)
		// An empty secret cannot open the account, so it is refused before any request.
		if (secret === "") return fail(recovery ? "sync_recovery_wrong" : "sync_password_wrong")
		const token = tokenOf(ctx)
		return withStoreAsync(ctx, async (store) => {
			const result = await joinSync({
				...ambientOf(ctx, store, origin, token),
				relayOrigin: origin,
				token,
				secret: recovery ? { recoveryKey: secret } : { password: secret },
			})
			if (isAppError(result)) return result
			const cycle = cycleFields(result.cycle)
			return ok({
				relay: origin,
				accountId: result.accountId,
				spaceId: result.spaceId,
				deviceId: result.deviceId,
				pulled: cycle.pulled,
				written: cycle.written,
				review: cycle.review,
			})
		})
	},
})
