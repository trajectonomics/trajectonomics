import type { JsonObject } from "@trajectonomics/sync-core"
import type { Output, Verdict } from "../engine"
import type { ApplyResult } from "../store/apply"
import type { Attempt, SpaceAttempt } from "./attempt"
import type { Counts, CycleSummary, RecordRef } from "./session"

/** The device comparison a write reports (ADR-0095 §9). */
export type Comparison = NonNullable<Output["comparison"]>

/** A cycle's summary before its attempt count is known. */
export type Written = Omit<CycleSummary, "attempts">

/**
 * The applied values of one space: the ones the comparison found (a join keeps none: the pull replaces its seeded row),
 * then the written ones.
 */
export function appliedOf(
	attempt: Attempt,
	space: SpaceAttempt,
	result: ApplyResult,
): Map<string, JsonObject> {
	const applied = new Map<string, JsonObject>(attempt.skipLocalEdits ? [] : space.before.applied)
	for (const [key, values] of result.applied) applied.set(key, values)
	return applied
}

/** The review codes after this write: null for a record written, the codes for one kept for review. */
export function reviewOf(result: ApplyResult): Map<string, string[] | null> {
	const review = new Map<string, string[] | null>()
	for (const key of result.written) review.set(key, null)
	for (const [key, codes] of result.review) review.set(key, codes)
	return review
}

/**
 * What a committed write reports: the changes pulled from every space, the verdicts of every space, the records the ledger
 * wrote and kept, the ledger's device comparison, and the spaces this write found deleted that were not already deleted
 * when they were loaded.
 */
export function summaryOf(
	attempt: Attempt,
	ledger: ApplyResult,
	comparison: Comparison | undefined,
): Written {
	return {
		pulled: attempt.spaces.reduce((sum, space) => sum + space.pulled, 0),
		verdicts: countsOf(attempt.spaces.flatMap((space) => space.feed.verdicts)),
		written: ledger.written.map(refOf),
		review: [...ledger.review].map(([key, codes]) => ({ ...refOf(key), codes })),
		comparison: comparison ?? null,
		deletedSpaces: attempt.spaces
			.filter((space) => !space.loaded.state.deleted && space.feed.state.deleted)
			.map((space) => space.loaded.state.spaceId),
	}
}

function refOf(key: string): RecordRef {
	const [type, id] = JSON.parse(key) as [string, string]
	return { type, id }
}

function countsOf(verdicts: readonly Verdict[]): Counts {
	const count = (kind: Verdict["verdict"]): number =>
		verdicts.filter((v) => v.verdict === kind).length
	return {
		applied: count("applied"),
		held: count("held"),
		refused: count("refused"),
		warned: count("warned"),
	}
}
