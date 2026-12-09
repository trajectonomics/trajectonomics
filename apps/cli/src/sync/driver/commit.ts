import type { Database } from "bun:sqlite"
import { type AppError, isAppError } from "../../errors"
import type { ApplyResult } from "../store/apply"
import { localEdits } from "../store/local-edits"
import { storedRev } from "../store/tables"
import { readRecords } from "../store/tables-records"
import type { Attempt, SpaceAttempt } from "./attempt"
import { emptyResult, extraOf, resultOf, sameEdits } from "./commit-apply"
import { type Comparison, summaryOf, type Written } from "./commit-summary"
import { type Feed, feed } from "./feed"
import { persistEngine } from "./persist"
import type { Session } from "./session"
import { immediate, type Outcome } from "./tx"

/**
 * The final write of an attempt (ADR-0095 §5 and §6): inside one `BEGIN IMMEDIATE`, each space's rev, and the ledger's local
 * edits, are compared with the ones the attempt started from. A difference means another writer got in, so nothing is written
 * and the attempt is run again. Otherwise the changes are applied, the device comparison of each space is fed, and every
 * space's engine is persisted. The hook runs, and is awaited, before the transaction opens.
 */
export async function commitAttempt(
	session: Session,
	attempt: Attempt,
): Promise<Written | "retry" | AppError> {
	await session.hooks?.beforeCommit?.()
	const done = await immediate(session.db, () => settle(session, attempt))
	// Only a committed write records a deletion on the session, so an inner pull that committed one is never lost
	// when its caller drops the cycle summary.
	if (done !== "retry" && !isAppError(done)) {
		for (const spaceId of done.deletedSpaces) session.deletedSpaces.add(spaceId)
	}
	return done
}

/** One space's part of a write: what its apply gave, and its device comparison. */
type Settled = {
	readonly space: SpaceAttempt
	readonly result: ApplyResult
	readonly comparison: Comparison | undefined
}

async function settle(
	session: Session,
	attempt: Attempt,
): Promise<Outcome<Written | "retry" | AppError>> {
	if (!holds(session.db, attempt)) return { commit: false, value: "retry" }
	const settled: Settled[] = []
	for (const space of attempt.spaces) {
		const result = await resultOf(session, space)
		if (isAppError(result)) return { commit: false, value: result }
		const comparison = await compareIfClean(space.feed, result.review.size === 0)
		settled.push({ space, result, comparison })
	}
	for (const one of settled) {
		const extra = extraOf(attempt, one.space, one.result, one.comparison)
		persistEngine(session.db, one.space.feed.state, one.space.loaded, extra)
	}
	const ledger = settled.find((one) => one.space.loaded.ledger)
	return {
		commit: true,
		value: summaryOf(attempt, ledger?.result ?? emptyResult(), ledger?.comparison),
	}
}

/** Whether every space's rev, and the ledger's local edits, are still the ones the attempt started from (ADR-0095 §5). */
function holds(db: Database, attempt: Attempt): boolean {
	return attempt.spaces.every((space) => {
		const spaceId = space.loaded.state.spaceId
		if (storedRev(db, spaceId) !== space.loaded.rev) return false
		return !space.loaded.ledger || sameEdits(localEdits(db, readRecords(db, spaceId)), space.before)
	})
}

/** The device comparison runs only when nothing is held, waiting, quarantined or in review (ADR-0095 §9). */
async function compareIfClean(f: Feed, noReview: boolean): Promise<Comparison | undefined> {
	const state = f.state
	const pending = state.held.length + state.waiting.length + state.quarantined.length
	if (!noReview || pending > 0) return undefined
	return (await feed(f, { client: "compare" })).comparison
}
