import { z } from "zod"

const refSchema = z.strictObject({
	type: z.string().describe("The record's type, such as account or transaction."),
	id: z.string().describe("The record's id."),
})

const reviewSchema = refSchema.extend({
	codes: z.array(z.string()).describe("The codes that kept the record for review."),
})

const verdictSchema = z.strictObject({
	applied: z.number().int().describe("Changes applied to the ledger."),
	held: z.number().int().describe("Changes held for `sync approve`."),
	refused: z.number().int().describe("Changes refused by the checks."),
	warned: z.number().int().describe("Changes applied with a warning."),
})

const comparisonSchema = z.strictObject({
	agree: z.number().int().describe("Devices whose last comparison matched this one's."),
	disagree: z.array(z.string()).describe("Device ids whose comparison did not match."),
})

const departedSchema = z.strictObject({
	spaceId: z.string().describe("The space this device departed."),
	reason: z
		.enum(["removed", "left", "deleted", "other-device"])
		.describe(
			"Why the space was detached: removed or left by this account, deleted, or detached by another device.",
		),
})

/** The fields every pull cycle reports (ADR-0095 §5 to §9 and §11); the leaves that run a cycle state them all. */
export const cycleShape: {
	attempts: z.ZodNumber
	pulled: z.ZodNumber
	verdicts: z.ZodObject<{
		applied: z.ZodNumber
		held: z.ZodNumber
		refused: z.ZodNumber
		warned: z.ZodNumber
	}>
	written: z.ZodArray<z.ZodObject<{ type: z.ZodString; id: z.ZodString }>>
	review: z.ZodArray<
		z.ZodObject<{ type: z.ZodString; id: z.ZodString; codes: z.ZodArray<z.ZodString> }>
	>
	comparison: z.ZodNullable<z.ZodObject<{ agree: z.ZodNumber; disagree: z.ZodArray<z.ZodString> }>>
	departed: z.ZodArray<
		z.ZodObject<
			{
				spaceId: z.ZodString
				reason: z.ZodEnum<{
					deleted: "deleted"
					left: "left"
					"other-device": "other-device"
					removed: "removed"
				}>
			},
			z.core.$strict
		>
	>
	deleted_spaces: z.ZodArray<z.ZodString>
} = {
	attempts: z.number().int().describe("How many times the cycle tried to commit: at most three."),
	pulled: z.number().int().describe("How many changes the relay sent."),
	verdicts: verdictSchema.describe("How many changes got each verdict."),
	written: z.array(refSchema).describe("The records this cycle wrote into the ledger."),
	review: z.array(reviewSchema).describe("The records kept for review, with their codes."),
	comparison: comparisonSchema
		.nullable()
		.describe("This device's comparison with the others, or null when there was none."),
	departed: z
		.array(departedSchema)
		.describe("The spaces this cycle departed and detached, in the order they were detached."),
	deleted_spaces: z
		.array(z.string())
		.describe(
			"The spaces their owner deleted that no earlier pull or push had reported. Only sync pull and sync push report them; other commands give an empty list.",
		),
}
