import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { readSecret, withSession } from "../../sync/command-support"
import { askToJoin } from "../../sync/driver/join-space"
import { joinAskedOutput } from "../../sync/output/sharing"

export const joinSpace: Leaf = defineCommand({
	name: "join-space",
	summary: "Ask to join a space from its invite link, read from stdin",
	description:
		"Reads one line of invite link from stdin and sends this account's join request to the relay. The link's relay must be this device's relay, or nothing is sent. The answer carries this account's safety code: read it out to the person who invited you, and they compare it before they admit you. Run `sync accept` after they admit you.",
	positionals: [],
	input: z.strictObject({
		myName: z.string().min(1).describe("The name the inviter sees with your safety code."),
	}),
	output: joinAskedOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync join-space --my-name Bob`,
			description:
				"Refuses a line that is not an invite link, before anything is sent: exit 2, sync_link_invalid.",
		},
	],
	errorCodes: [
		"sync_link_invalid",
		"sync_relay_mismatch",
		"sync_bad_name",
		"sync_relay_unreachable",
		"sync_relay_refused",
		"sync_keys_corrupt",
		"sync_keys_missing",
		"sync_not_set_up",
	],
	run: async (input, ctx) => {
		const link = await readSecret(ctx)
		return withSession(ctx, async (session) => {
			const asked = await askToJoin(session, { link, myName: input.myName })
			return isAppError(asked) ? asked : ok(asked)
		})
	},
})
