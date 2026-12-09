import { z } from "zod"
import type { CycleSummary } from "../driver/session"
import { cycleShape } from "./cycle-shape"

/** A record, named by its type and id. */
export type Ref = { type: string; id: string }

/** A record kept for review, with the codes that kept it (ADR-0095 §4). */
export type ReviewRef = Ref & { codes: string[] }

/** How many changes of each verdict a run gave (ADR-0095 §8). */
export type Verdicts = { applied: number; held: number; refused: number; warned: number }

/** This device's comparison with the others: how many agree, and which devices disagree (ADR-0095 §9). */
export type Comparison = { agree: number; disagree: string[] }

/** A space this cycle departed, and why: this account was removed or left, the space was deleted, or another device detached it. */
export type Departed = { spaceId: string; reason: "removed" | "left" | "deleted" | "other-device" }

/** The fields every pull cycle reports (ADR-0095 §5 to §9); the leaves that run a cycle state them all. */
export type CycleOutput = {
	attempts: number
	pulled: number
	verdicts: Verdicts
	written: Ref[]
	review: ReviewRef[]
	comparison: Comparison | null
	departed: Departed[]
	deleted_spaces: string[]
}

/** `sync pull`: the cycle, and the devices whose comparison disagreed. */
export type PullOutput = CycleOutput & { disagree: string[] }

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
		departed: cycle.departed.map(({ spaceId, reason }) => ({ spaceId, reason })),
		deleted_spaces: [...deletedSpaces],
	}
}

export const pullOutput: z.ZodType<PullOutput> = z.strictObject({
	...cycleShape,
	disagree: z.array(z.string()).describe("Device ids that disagree with this device's comparison."),
})
