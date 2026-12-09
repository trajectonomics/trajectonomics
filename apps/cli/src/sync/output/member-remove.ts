import { z } from "zod"
import type { RemoveOutcome } from "../driver/member-remove"
import { idSchema } from "./sharing"

const resignSchema = z.strictObject({
	entry: z.number().int().describe("The remove entry number the re-sign vouches under."),
	resigned: z.number().int().describe("Changes re-signed and accepted by the relay."),
	skipped: z.number().int().describe("Changes skipped because this device holds them pending."),
	unreadable: z.number().int().describe("Changes this device could not read or the relay refused."),
})

const removedSchema = z.strictObject({
	spaceId: idSchema,
	accountId: z.string().describe("The account removed from the space."),
	name: z.string().nullable().describe("The name the removed member's card gave, or null."),
	n: z.number().int().describe("The number of the remove entry in the space's log."),
	epoch: z.number().int().describe("The epoch the remove entry starts."),
	resign: resignSchema.describe("What the re-sign owed for the remove did."),
})

const dryRunSchema = z.strictObject({
	spaceId: idSchema,
	accountId: z.string().describe("The account that would be removed from the space."),
	dryRun: z
		.literal(true)
		.describe("True when nothing was written and only the re-sign was scoped."),
	records: z
		.array(
			z.strictObject({
				type: z.string().describe("The record's type, such as account or transaction."),
				id: z.string().describe("The record's id."),
				deleted: z.boolean().describe("True when the record is a tombstone."),
			}),
		)
		.describe("The records the re-sign would vouch for, by type then id."),
	skipped: z.number().int().describe("Changes skipped because this device holds them pending."),
	unreadable: z.number().int().describe("Changes this device could not read."),
})

/** `sync remove`: the remove entry and its re-sign, or with `--dry-run` only what the re-sign would vouch for. */
export const removeOutput: z.ZodType<RemoveOutcome> = z.union([removedSchema, dryRunSchema])
