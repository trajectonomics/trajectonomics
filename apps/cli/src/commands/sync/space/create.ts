import { z } from "zod"
import type { Leaf } from "../../../command"
import { defineCommand, ok } from "../../../command"
import { fail, isAppError } from "../../../errors"
import { PROGRAM_NAME } from "../../../program-name"
import { withSession } from "../../../sync/command-support"
import { DEFAULT_SUMMARY } from "../../../sync/driver/share-names"
import { createSpace } from "../../../sync/driver/space-create"
import { spaceCreatedOutput } from "../../../sync/output/sharing"

export const create: Leaf = defineCommand({
	name: "create",
	summary: "Make a household or a summary space that this account owns",
	description:
		"Makes a new space: a household shares this ledger with the people you invite, and a summary space shares only summaries, read-only. The space's genesis is signed by this account and posted to the relay. A household then moves this ledger into the space and seeds it, so this device's ledger becomes the household's ledger.",
	positionals: [],
	input: z.strictObject({
		kind: z
			.enum(["household", "summary"])
			.describe("household: a shared ledger. summary: summaries only."),
		name: z.string().min(1).describe("The space's name, as the people in it see it."),
		myName: z.string().min(1).describe("The name this account shows in the space."),
		summary: z
			.array(z.enum(["openjot.month-summary", "openretire.plan-summary"]))
			.default([])
			.describe(
				"For a summary space: a summary type to switch on. Repeat it. Defaults to the plan summary.",
			),
	}),
	output: spaceCreatedOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync space create --kind summary --name Plan --my-name Alice`,
			description:
				"Make a summary space named Plan, shown as Alice. Its summaries are shared read-only.",
		},
		{
			command: `${PROGRAM_NAME} sync space create --kind household --name Home --my-name Alice --json`,
			description:
				"Make a household named Home, shown as Alice, and move this ledger into it. Prints JSON.",
		},
	],
	errorCodes: [
		"sync_not_set_up",
		"sync_bad_name",
		"invalid_input",
		"sync_already_in_household",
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
		"sync_space_untrusted",
	],
	run: (input, ctx) =>
		withSession(ctx, async (session) => {
			if (input.kind === "household" && input.summary.length > 0) {
				return fail("invalid_input", {
					message: `--summary is for a summary space; ${PROGRAM_NAME} sync space create --kind summary takes it.`,
					path: "summary",
				})
			}
			const summaries = input.summary.length > 0 ? input.summary : [DEFAULT_SUMMARY]
			const made = await createSpace(session, {
				kind: input.kind,
				name: input.name,
				myName: input.myName,
				summaries: input.kind === "summary" ? summaries : [],
			})
			return isAppError(made) ? made : ok(made)
		}),
})
