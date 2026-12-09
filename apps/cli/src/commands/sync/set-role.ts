import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { withSession } from "../../sync/command-support"
import { setRoleMember } from "../../sync/driver/member-role"
import { roleChangedOutput } from "../../sync/output/member-role"

export const setRole: Leaf = defineCommand({
	name: "set-role",
	summary: "Change a member's role in a space, and re-sign what a demotion takes away",
	description:
		"Posts a set-role entry to the space's membership log. A demotion that takes writing away starts a new epoch and re-signs that member's changes under it, as sync remove does. Promoting a member to admin needs keys the owner vouched for. To remove someone else, use sync remove; to leave a space yourself, use sync leave.",
	positionals: [],
	input: z.strictObject({
		space: z.string().min(1).describe("The space's id, as sync spaces lists it."),
		member: z
			.string()
			.min(1)
			.describe("The account id whose role changes, as sync members lists it."),
		role: z.enum(["admin", "writer", "reader"]).describe("The member's new role."),
	}),
	output: roleChangedOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} sync set-role --space 0123456789abcdef0123456789abcdef --member acct-1 --role reader --json`,
			description: "Refuses a space id this device does not hold: exit 2, sync_no_such_space.",
		},
	],
	errorCodes: [
		"sync_not_set_up",
		"sync_no_such_space",
		"sync_personal_space",
		"invalid_input",
		"sync_no_such_member",
		"sync_not_allowed",
		"sync_keys_not_vouched",
		"sync_missing_epoch_key",
		"sync_entry_refused",
		"sync_resign_refused",
		"sync_relay_unreachable",
		"sync_relay_refused",
		"sync_relay_restoring",
		"sync_keys_corrupt",
		"sync_keys_missing",
		"sync_busy",
		"sync_push_conflict",
		"sync_copy_failed",
		"sync_self_check_failed",
	],
	run: (input, ctx) =>
		withSession(ctx, async (session) => {
			const changed = await setRoleMember(session, {
				spaceId: input.space,
				accountId: input.member,
				role: input.role,
			})
			return isAppError(changed) ? changed : ok(changed)
		}),
})
