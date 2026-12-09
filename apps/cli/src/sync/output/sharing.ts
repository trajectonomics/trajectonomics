import type { InviteRole } from "@trajectonomics/sync-core"
import { z } from "zod"
import type { InviteMade } from "../driver/invite-create"
import type { JoinAsked } from "../driver/join-space"
import type { CreatedSpace } from "../driver/space-create"
import type { SpaceRow } from "../driver/spaces-list"

/** A space or invite id: 32 lowercase hex characters. */
export const idSchema: z.ZodType<string> = z
	.string()
	.regex(/^[0-9a-f]{32}$/, "a space or invite id is 32 lowercase hex characters")

/** The roles an invite may grant (ADR 0004, decision 2). */
export const inviteRoleSchema: z.ZodType<InviteRole> = z.enum(["admin", "writer", "reader"])

/** The history an invite may offer: every epoch this account holds, or only from now on (ADR 0010, decision 6). */
export const historySchema: z.ZodType<"all" | "from-now"> = z.enum(["all", "from-now"])

/** `sync space create`: the new space's id, kind and name. */
export const spaceCreatedOutput: z.ZodType<CreatedSpace> = z.strictObject({
	spaceId: idSchema.describe("The new space's id."),
	kind: z.enum(["household", "summary"]),
	name: z.string().describe("The space's name."),
})

/** `sync spaces`: every space this device holds. */
export const spacesOutput: z.ZodType<{ readonly spaces: readonly SpaceRow[] }> = z.strictObject({
	spaces: z.array(
		z.strictObject({
			spaceId: idSchema,
			kind: z.enum(["personal", "household", "summary"]).nullable(),
			name: z.string().nullable(),
			role: z.string().nullable(),
			members: z.number().int(),
			ledger: z.boolean(),
			waiting: z
				.strictObject({
					name: z.string().nullable(),
					inviterName: z.string().nullable(),
					inviterSafetyCode: z.string().nullable(),
					role: z.string(),
				})
				.nullable(),
		}),
	),
})

/** `sync invite`: the link to share, and the invite's id, role, history and expiry. */
export const inviteOutput: z.ZodType<InviteMade> = z.strictObject({
	link: z
		.string()
		.describe("The invite link. It carries the secret in its fragment: share it, once."),
	inviteId: idSchema,
	role: inviteRoleSchema,
	history: historySchema,
	expiresAt: z.number().int().describe("The expiry, in milliseconds since the epoch."),
})

/** `sync join-space`: the space this device asked to join, and the safety code to read out. */
export const joinAskedOutput: z.ZodType<JoinAsked> = z.strictObject({
	spaceId: idSchema,
	status: z.literal("pending"),
	safetyCode: z.string().describe("This account's safety code: read it out to the inviter."),
})
