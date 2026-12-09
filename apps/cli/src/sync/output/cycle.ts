import { z } from "zod"
import type { CycleSummary } from "../driver/session"

/** A record, named by its type and id. */
export type Ref = { type: string; id: string }

/** A record kept for review, with the codes that kept it (ADR-0095 §4). */
export type ReviewRef = Ref & { codes: string[] }

/** How many changes of each verdict a run gave (ADR-0095 §8). */
export type Verdicts = { applied: number; held: number; refused: number; warned: number }

/** This device's comparison with the others: how many agree, and which devices disagree (ADR-0095 §9). */
export type Comparison = { agree: number; disagree: string[] }

/** The fields every pull cycle reports (ADR-0095 §5 to §9); the leaves that run a cycle state them all. */
export type CycleOutput = {
	attempts: number
	pulled: number
	verdicts: Verdicts
	written: Ref[]
	review: ReviewRef[]
	comparison: Comparison | null
	deleted_spaces: string[]
}

/** `sync pull`: the cycle, and the devices whose comparison disagreed. */
export type PullOutput = CycleOutput & { disagree: string[] }

/** One re-sign duty a push ran: its space and entry, and what it resigned, skipped and found unreadable. */
export type DutyOutput = {
	spaceId: string
	entry: number
	resigned: number
	skipped: number
	unreadable: number
}

/** `sync push`: the records pushed, the rounds that took, the re-sign duties run, then the last cycle. */
export type PushOutput = CycleOutput & {
	pushed: number
	rounds: number
	duties: { resigned: DutyOutput[] }
}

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

const cycleShape = {
	attempts: z.number().int().describe("How many times the cycle tried to commit: at most three."),
	pulled: z.number().int().describe("How many changes the relay sent."),
	verdicts: verdictSchema.describe("How many changes got each verdict."),
	written: z.array(refSchema).describe("The records this cycle wrote into the ledger."),
	review: z.array(reviewSchema).describe("The records kept for review, with their codes."),
	comparison: comparisonSchema
		.nullable()
		.describe("This device's comparison with the others, or null when there was none."),
	deleted_spaces: z
		.array(z.string())
		.describe(
			"The spaces their owner deleted that no earlier pull or push had reported. Only sync pull and sync push report them; other commands give an empty list.",
		),
}

export const cycleOutput: z.ZodType<CycleOutput> = z.strictObject(cycleShape)

/**
 * The cycle summary as plain data: the shape `cycleOutput` states, with no read-only arrays left in it. Only a
 * reporting pull or push passes the untold deleted spaces it marked told; every other cycle reports none.
 */
export function cycleFields(
	cycle: CycleSummary,
	deletedSpaces: readonly string[] = [],
): CycleOutput {
	return {
		attempts: cycle.attempts,
		pulled: cycle.pulled,
		verdicts: { ...cycle.verdicts },
		written: cycle.written.map(({ type, id }) => ({ type, id })),
		review: cycle.review.map(({ type, id, codes }) => ({ type, id, codes: [...codes] })),
		comparison:
			cycle.comparison === null
				? null
				: { agree: cycle.comparison.agree, disagree: [...cycle.comparison.disagree] },
		deleted_spaces: [...deletedSpaces],
	}
}

export const pullOutput: z.ZodType<PullOutput> = z.strictObject({
	...cycleShape,
	disagree: z.array(z.string()).describe("Device ids that disagree with this device's comparison."),
})

const dutySchema = z.strictObject({
	spaceId: z.string().describe("The space whose entry owed the re-sign."),
	entry: z.number().int().describe("The membership entry number the re-sign vouches under."),
	resigned: z.number().int().describe("Changes re-signed and accepted by the relay."),
	skipped: z.number().int().describe("Changes skipped because this device holds them pending."),
	unreadable: z.number().int().describe("Changes this device could not read or the relay refused."),
})

export const pushOutput: z.ZodType<PushOutput> = z.strictObject({
	...cycleShape,
	pushed: z.number().int().describe("How many records were pushed."),
	rounds: z.number().int().describe("How many rounds of prepare, push and answer ran."),
	duties: z
		.strictObject({
			resigned: z.array(dutySchema).describe("The re-sign duties this push ran, in entry order."),
		})
		.describe("The re-sign duties owed on this device's spaces."),
})
