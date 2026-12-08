import { z } from "zod"

/** The three bookkeeping columns every versioned row carries (cli ADR-0017). */
export const sync: {
	version: z.ZodType<number>
	createdAt: z.ZodType<string>
	updatedAt: z.ZodType<string>
} = {
	version: z.number().int().describe("The row's version."),
	createdAt: z.string().describe("When the row was created, verbatim."),
	updatedAt: z.string().describe("When the row was last changed, verbatim."),
}

/** A row's tombstone time: null while the row is live. */
export const deletedAt: z.ZodType<string | null> = z
	.string()
	.nullable()
	.describe("When the row was tombstoned, or null.")
