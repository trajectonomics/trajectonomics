import { z } from "zod"

/** `sync init`: the ids this device holds, what it pushed, and the recovery key until it is shown once. */
export type InitOutput = {
	relay: string
	accountId: string
	spaceId: string
	deviceId: string
	pushed: number
	seeded: boolean
	recoveryKey: string | null
	keyStore: "file"
}

/** `sync join`: the ids this device holds, what its first pull wrote, and what it kept for review. */
export type JoinOutput = {
	relay: string
	accountId: string
	spaceId: string
	deviceId: string
	pulled: number
	written: { type: string; id: string }[]
	review: { type: string; id: string; codes: string[] }[]
}

const refSchema = z.strictObject({
	type: z.string().describe("The record's type, such as account or transaction."),
	id: z.string().describe("The record's id."),
})

export const initOutput: z.ZodType<InitOutput> = z.strictObject({
	relay: z.string().describe("The relay origin this device syncs with."),
	accountId: z.string().describe("The account's id."),
	spaceId: z.string().describe("The personal space's id."),
	deviceId: z.string().describe("This device's id."),
	pushed: z.number().int().describe("How many records the setup pushed."),
	seeded: z.boolean().describe("True when this run wrote the sync.seed record."),
	recoveryKey: z
		.string()
		.nullable()
		.describe("The recovery key, shown once; null when an earlier run already showed it."),
	keyStore: z.literal("file").describe("Where the account key is kept: in the keys file."),
})

export const joinOutput: z.ZodType<JoinOutput> = z.strictObject({
	relay: z.string().describe("The relay origin this device syncs with."),
	accountId: z.string().describe("The account's id."),
	spaceId: z.string().describe("The personal space's id."),
	deviceId: z.string().describe("This device's id."),
	pulled: z.number().int().describe("How many changes the first pull received."),
	written: z.array(refSchema).describe("The records the first pull wrote."),
	review: z
		.array(
			refSchema.extend({
				codes: z.array(z.string()).describe("The codes that kept the record for review."),
			}),
		)
		.describe("The records kept for review, with their codes."),
})
