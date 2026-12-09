import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { fail, isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { ambientOf, readSecret, tokenOf } from "../../sync/command-support"
import { initSync } from "../../sync/driver/init"
import { checkPassword } from "../../sync/keys/password"
import { initOutput } from "../../sync/output/keys"
import { initBlocks, withoutRecoveryKey } from "../../sync/output/render"
import { relayOriginFrom } from "../../sync/relay/origin"
import { withStoreAsync } from "../../with-store"

export const init: Leaf = defineCommand({
	name: "init",
	summary: "Turn sync on for this ledger, and print its recovery key",
	description:
		"Makes the account's keys and its personal space, pushes every ledger row, and keeps the keys in sync/keys.json. The sync password is read from stdin, one line. Write the recovery key down: init prints it, and so does a rerun, until the first sync pull, push or approve removes it from sync/keys.json. Running init again finishes an earlier setup.",
	positionals: [],
	input: z.strictObject({
		relay: z
			.string()
			.optional()
			.describe("The relay origin. Defaults to TRAJ_SYNC_URL, then the hosted relay."),
	}),
	output: initOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync init`,
			description:
				"Read the sync password from stdin, turn sync on and print the recovery key once.",
		},
		{
			command: `${PROGRAM_NAME} sync init --json`,
			description:
				"Print the result as JSON. A rerun finishes the setup and shows no new recovery key.",
		},
	],
	errorCodes: [
		"sync_bad_relay_url",
		"sync_password_weak",
		"sync_password_wrong",
		"sync_already_set_up_elsewhere",
		"sync_relay_unreachable",
		"sync_relay_refused",
		"sync_relay_restoring",
		"sync_keys_corrupt",
		"sync_keys_missing",
		"sync_self_check_failed",
		"sync_busy",
		"sync_copy_failed",
		"sync_push_conflict",
		"sync_resign_refused",
		"sync_missing_epoch_key",
		"sync_entry_refused",
	],
	render: { display: withoutRecoveryKey, blocks: initBlocks },
	run: async (input, ctx) => {
		const origin = relayOriginFrom({ flag: input.relay, env: ctx.env })
		if (isAppError(origin)) return origin
		// The password is checked before any request, so a weak one never reaches the relay.
		const password = await readSecret(ctx)
		const check = checkPassword(password)
		if (!check.ok) return fail("sync_password_weak", { message: check.reason })
		const token = tokenOf(ctx)
		return withStoreAsync(ctx, async (store) => {
			const result = await initSync({
				...ambientOf(ctx, store, origin, token),
				relayOrigin: origin,
				token,
				password,
			})
			if (isAppError(result)) return result
			return ok({
				relay: origin,
				accountId: result.accountId,
				spaceId: result.spaceId,
				deviceId: result.deviceId,
				pushed: result.pushed.pushed,
				seeded: result.seeded,
				recoveryKey: result.recoveryKey,
				keyStore: "file" as const,
			})
		})
	},
})
