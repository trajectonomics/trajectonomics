import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { withSession } from "../../sync/command-support"
import { membersOf } from "../../sync/driver/members-list"
import { membersOutput } from "../../sync/output/sharing-people"

export const members: Leaf = defineCommand({
	name: "members",
	summary: "List the members of a space, with their names and safety codes",
	description:
		"Reads the space's membership from this device's own tables: each member's role, the name its card gives, and the safety code to compare with the one the person reads out. It sends nothing.",
	positionals: [],
	input: z.strictObject({
		space: z.string().min(1).describe("The space's id, as sync spaces lists it."),
	}),
	output: membersOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync members --space 0123456789abcdef0123456789abcdef`,
			description: "Refuses a space id this device does not hold: exit 2, sync_no_such_space.",
		},
	],
	errorCodes: ["sync_no_such_space", "sync_keys_corrupt", "sync_keys_missing"],
	run: (input, ctx) =>
		withSession(ctx, async (session) => {
			const rows = await membersOf(session, input.space)
			return isAppError(rows) ? rows : ok({ members: rows })
		}),
})
