import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { withSession } from "../../sync/command-support"
import { spacesOf } from "../../sync/driver/spaces-list"
import { spacesOutput } from "../../sync/output/sharing"

export const spaces: Leaf = defineCommand({
	name: "spaces",
	summary: "List the spaces this device holds, and any it is waiting to join",
	description:
		"Reads this device's tables and sends nothing: each space's kind, name, this account's role, its member count, whether it holds the ledger, and for a space waiting for this account to confirm it, who invited it and the safety code to check.",
	positionals: [],
	input: z.strictObject({}),
	output: spacesOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync spaces`,
			description:
				"List the spaces this device holds, with each one's kind, role and member count.",
		},
	],
	errorCodes: ["sync_keys_corrupt", "sync_keys_missing"],
	run: (_input, ctx) =>
		withSession(ctx, async (session) => {
			const rows = await spacesOf(session)
			return isAppError(rows) ? rows : ok({ spaces: rows })
		}),
})
