import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { dataDirectoryOf } from "../../sync/command-support"
import { syncStatus } from "../../sync/driver/status"
import { statusOutput } from "../../sync/output/status"
import { withStore } from "../../with-store"

export const status: Leaf = defineCommand({
	name: "status",
	summary: "Show this device's sync state: the relay, the space, what is unpushed or held",
	description:
		"Reads the keys file and the ledger's sync tables. It sends nothing, so it works with no relay. A ledger that was never set up reports what is missing.",
	positionals: [],
	input: z.strictObject({}),
	output: statusOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync status`,
			description: "Show the sync state in words.",
		},
		{
			command: `${PROGRAM_NAME} sync status --json`,
			description: "Show the sync state as JSON.",
		},
	],
	errorCodes: ["sync_keys_corrupt"],
	run: (_input, ctx) =>
		withStore(ctx, (store) => {
			const current = syncStatus(dataDirectoryOf(ctx), store.database)
			return isAppError(current) ? current : ok(current)
		}),
})
