import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { withSession } from "../../sync/command-support"
import { listRequests } from "../../sync/driver/requests"
import { requestsOutput } from "../../sync/output/sharing-people"

export const requests: Leaf = defineCommand({
	name: "requests",
	summary: "List the join requests waiting on the spaces this account runs",
	description:
		"For each space this account owns or administers, reads its invites from the relay and checks each request against this device's own invite. A request whose MAC or card does not check is cleared from the relay, and reported as cleared. Compare each pending request's safety code with the one the invitee reads out before you admit it.",
	positionals: [],
	input: z.strictObject({}),
	output: requestsOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync requests`,
			description: "List the join requests waiting on this account's spaces.",
		},
	],
	errorCodes: [
		"sync_relay_unreachable",
		"sync_relay_refused",
		"sync_keys_corrupt",
		"sync_keys_missing",
		"sync_not_set_up",
	],
	run: (_input, ctx) =>
		withSession(ctx, async (session) => {
			const listed = await listRequests(session)
			return isAppError(listed) ? listed : ok(listed)
		}),
})
