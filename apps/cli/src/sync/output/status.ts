import { z } from "zod"
import type { SyncStatus } from "../driver/status"

/** A JSON object the relay stored. A `z.custom` type has no JSON Schema form, so `traj schema` would fail on it. */
const jsonObject = z.record(z.string(), z.json())

const recordRef = z.strictObject({
	type: z.string().describe("The record's type, such as account or transaction."),
	id: z.string().describe("The record's id."),
})

const countedRecords = z.strictObject({
	count: z.number().int().describe("How many records or changes there are."),
	records: z.array(recordRef).describe("Each one, by type and id."),
})

/** `sync status`: the driver's status as it returns it. The annotation keeps its read-only arrays as they are. */
export const statusOutput: z.ZodType<SyncStatus> = z.discriminatedUnion("setUp", [
	z.strictObject({
		setUp: z.literal(false),
		missing: z
			.array(z.string())
			.describe("What is missing: the keys file, the sync state, or both."),
	}),
	z.strictObject({
		setUp: z.literal(true),
		relay: z.string().describe("The relay origin this device syncs with."),
		accountId: z.string().describe("The account's id."),
		spaceId: z.string().describe("The personal space's id."),
		deviceId: z.string().nullable().describe("This device's id."),
		generation: z.string().nullable().describe("The space's generation, as the relay reports it."),
		highestSeq: z.number().int().describe("The highest change sequence this device has pulled."),
		deleted: z
			.boolean()
			.describe("True when the owner deleted this space and sync for it has stopped."),
		deletedTold: z
			.boolean()
			.describe(
				"True when a pull or push has already told this device the owner deleted the space.",
			),
		unpushed: countedRecords.describe("Records with an edit the relay has not seen."),
		held: countedRecords.describe("Changes held for `sync approve`."),
		quarantined: countedRecords.describe("Changes the checks quarantined."),
		waiting: z.strictObject({
			count: z.number().int().describe("How many changes wait for a recheck."),
			blindIds: z
				.array(z.string())
				.describe("Their blind ids: their records are not decrypted yet."),
		}),
		review: z.array(
			recordRef.extend({
				codes: z.array(z.string()).describe("The codes that kept the record for review."),
			}),
		),
		keyStore: z.literal("file").describe("Where the account key is kept."),
		keyNote: z.string().describe("What protects the account key."),
		comparison: jsonObject.nullable().describe("The last device comparison, or null."),
		gone: jsonObject.nullable().describe("The last report of a device that left, or null."),
	}),
])
