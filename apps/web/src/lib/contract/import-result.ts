/**
 * The JSON `traj tx import - --json` prints on success, as stated by `traj schema tx import --json`.
 * A rejected import is an error envelope instead, kept as the CLI printed it ([read.ts](read.ts)).
 */
import { z } from "zod"

/** One posting of a written transaction, naming the account by the id `traj` states. */
const writtenPosting = z.strictObject({
	ordinal: z.number().int().safe(),
	accountId: z.string(),
	amount: z.string(),
	currency: z.string(),
	dimensions: z.record(z.string(), z.string()).nullable(),
})

/** The transaction a row wrote. Its id is null under `--dry-run`, as `traj` states it. */
const writtenTransaction = z.strictObject({
	id: z.string().nullable(),
	date: z.string(),
	memo: z.string().nullable(),
	linkedTo: z.string().nullable(),
	externalRef: z.string().nullable(),
	version: z.number().int().safe(),
	createdAt: z.string(),
	updatedAt: z.string(),
	postings: z.array(writtenPosting),
})

/** One row of a successful import, in file order: `duplicate` is a re-save of identical content. */
const importedRow = z.strictObject({
	line: z.number().int().safe(),
	status: z.enum(["added", "duplicate"]),
	externalRef: z.string(),
	transaction: writtenTransaction,
})

/** `traj tx import - --json`: the batch, each row in file order, and what it did. */
export const importResult = z.strictObject({
	dryRun: z.boolean(),
	file: z.string(),
	rows: z.array(importedRow),
	counts: z.strictObject({
		added: z.number().int().safe(),
		duplicate: z.number().int().safe(),
		rejected: z.literal(0),
	}),
})
export type ImportResult = z.infer<typeof importResult>
