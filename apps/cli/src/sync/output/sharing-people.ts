import { z } from "zod"
import type { Accepted } from "../driver/accept"
import type { Admitted } from "../driver/admit"
import type { Declined } from "../driver/decline"
import type { MemberRow } from "../driver/members-list"
import type { RequestRow } from "../driver/requests"
import { historySchema, idSchema, inviteRoleSchema } from "./sharing"

/** `sync requests`: the join requests waiting on this account's spaces, and the ones cleared or refused. */
export const requestsOutput: z.ZodType<{ readonly requests: readonly RequestRow[] }> =
	z.strictObject({
		requests: z.array(
			z.discriminatedUnion("status", [
				z.strictObject({
					status: z.literal("pending"),
					inviteId: idSchema,
					spaceId: idSchema,
					spaceName: z.string().nullable(),
					role: inviteRoleSchema,
					history: historySchema,
					accountId: z.string(),
					name: z.string(),
					safetyCode: z.string(),
				}),
				z.strictObject({
					status: z.enum(["cleared", "refused"]),
					inviteId: idSchema,
					spaceId: idSchema,
					reason: z.string(),
				}),
			]),
		),
	})

/** `sync admit`: the member the space now holds. */
export const admitOutput: z.ZodType<Admitted> = z.strictObject({
	spaceId: idSchema,
	inviteId: idSchema,
	accountId: z.string(),
	name: z.string(),
	role: inviteRoleSchema,
	history: historySchema,
	n: z.number().int().describe("The number of the add entry in the space's log."),
})

/** `sync decline`: the invite removed. */
export const declineOutput: z.ZodType<Declined> = z.strictObject({
	spaceId: idSchema,
	inviteId: idSchema,
	declined: z.literal(true),
})

/** `sync accept`: the space this account confirmed, its kind and name, and whether the ledger moved into it. */
export const acceptOutput: z.ZodType<Accepted> = z.strictObject({
	spaceId: idSchema,
	kind: z.enum(["household", "summary"]),
	name: z.string(),
	role: z.string(),
	ledger: z.boolean().describe("True when this household now holds the ledger."),
})

/** `sync members`: each member of a space, with the name its card gives and the safety code to compare. */
export const membersOutput: z.ZodType<{ readonly members: readonly MemberRow[] }> = z.strictObject({
	members: z.array(
		z.strictObject({
			accountId: z.string(),
			role: z.string(),
			name: z.string().nullable(),
			safetyCode: z.string(),
			you: z.boolean(),
		}),
	),
})
