import { z } from "zod"
import type { RoleChanged } from "../driver/member-role"
import { idSchema } from "./sharing"

const resignSchema = z.strictObject({
	entry: z.number().int().describe("The set-role entry number the re-sign vouches under."),
	resigned: z.number().int().describe("Changes re-signed and accepted by the relay."),
	skipped: z.number().int().describe("Changes skipped because this device holds them pending."),
	unreadable: z.number().int().describe("Changes this device could not read or the relay refused."),
})

/** `sync set-role`: the member's old and new roles, the entry posted, and any re-sign it owed. */
export const roleChangedOutput: z.ZodType<RoleChanged> = z.strictObject({
	spaceId: idSchema,
	accountId: z.string().describe("The account whose role changed."),
	from: z.string().describe("The member's role before the change."),
	to: z.enum(["admin", "writer", "reader"]).describe("The member's new role."),
	n: z.number().int().describe("The number of the set-role entry in the space's log."),
	newEpoch: z
		.boolean()
		.describe("True when the set-role entry starts a new epoch and carries a key commitment."),
	resign: resignSchema
		.nullable()
		.describe("What the re-sign owed for the set-role did, or null when it owed none."),
})
