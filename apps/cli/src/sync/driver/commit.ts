import {
	canonicalize,
	type JsonObject,
	type JsonValue,
	type RecordState,
} from "@trajectonomics/sync-core"
import { type AppError, isAppError } from "../../errors"
import { applyRecords } from "../store/apply"
import { syncContext } from "../store/context"
import { type LocalEdits, localEdits } from "../store/local-edits"
import { readRecords, storedRev } from "../store/tables"
import type { Attempt } from "./attempt"
import { appliedOf, type Comparison, reviewOf, summaryOf, type Written } from "./commit-summary"
import { type Feed, feed } from "./feed"
import { type Previous, persistEngine } from "./persist"
import { type Session, storeClockOf } from "./session"
import { immediate, type Outcome } from "./tx"

/**
 * The final write of an attempt (ADR-0095 §5 and §6): inside one `BEGIN IMMEDIATE`, the sync state's rev and the
 * local edits are compared with the ones the attempt started from; a difference means another writer got in, so
 * nothing is written and the attempt is run again. Otherwise the changed records are applied, the follow-ups and
 * the device comparison are fed, and the engine is persisted. The hook runs, and is awaited, before the
 * transaction opens.
 */
export async function commitAttempt(
	session: Session,
	attempt: Attempt,
	previous: Previous,
): Promise<Written | "retry" | AppError> {
	await session.hooks?.beforeCommit?.()
	return immediate(session.db, () => settle(session, attempt, previous))
}

async function settle(
	session: Session,
	attempt: Attempt,
	previous: Previous,
): Promise<Outcome<Written | "retry" | AppError>> {
	const { db } = session
	if (storedRev(db) !== previous.rev) return { commit: false, value: "retry" }
	if (!sameEdits(localEdits(db, readRecords(db)), attempt.before)) {
		return { commit: false, value: "retry" }
	}
	const f = attempt.feed
	const result = applyRecords(syncContext(db, storeClockOf(session)), recordsOf(f))
	if (isAppError(result)) return { commit: false, value: result }
	for (const edit of result.followUps) {
		await feed(f, {
			client: "edit",
			type: edit.type,
			id: edit.id,
			field: edit.field,
			value: edit.value,
			atMs: session.now(),
		})
	}
	const comparison = await compareIfClean(f, result.review.size === 0)
	persistEngine(db, f.state, previous, {
		applied: appliedOf(attempt, result),
		review: reviewOf(result),
		accepted: attempt.accepted,
		...(comparison === undefined ? {} : { comparison: comparison as unknown as JsonObject }),
	})
	return { commit: true, value: summaryOf(attempt, result, comparison) }
}

/** The records a write applies: every changed one, as the engine holds it now. */
function recordsOf(f: Feed): RecordState[] {
	return [...f.changed.keys()].flatMap((key) => {
		const record = f.state.records.get(key)
		return record === undefined ? [] : [record]
	})
}

function sameEdits(now: LocalEdits, before: LocalEdits): boolean {
	return editTexts(now) === editTexts(before)
}

function editTexts(edits: LocalEdits): string {
	return edits.edits
		.map((edit) => canonicalize(edit as unknown as JsonValue))
		.sort()
		.join("\n")
}

/** The device comparison runs only when nothing is held, waiting, quarantined or in review (ADR-0095 §9). */
async function compareIfClean(f: Feed, noReview: boolean): Promise<Comparison | undefined> {
	const state = f.state
	const pending = state.held.length + state.waiting.length + state.quarantined.length
	if (!noReview || pending > 0) return undefined
	return (await feed(f, { client: "compare" })).comparison
}
