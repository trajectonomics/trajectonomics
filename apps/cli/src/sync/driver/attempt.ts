import { type AppError, isAppError } from "../../errors"
import type { EngineState } from "../engine"
import { type LocalEdits, localEdits } from "../store/local-edits"
import { keyOf } from "../store/mapping"
import { readRecords } from "../store/tables"
import { ensureDailyCopy } from "./copy"
import { type Feed, feed, newFeed } from "./feed"
import { type Accepted, membershipStep } from "./log-step"
import { meStep } from "./me-step"
import type { Previous } from "./persist"
import { pullStep } from "./pull-step"
import { depsOf, type Session } from "./session"

/**
 * What one attempt at a write computed, before any write: the engine after its steps, the local edits the
 * comparison found at the start (`before`), the envelopes it accepted, and the pulled count.
 */
export type Attempt = {
	readonly feed: Feed
	readonly before: LocalEdits
	readonly accepted: readonly Accepted[]
	readonly pulled: number
	readonly skipLocalEdits: boolean
}

export type AttemptOptions = {
	/** Joins skip feeding local edits: the seeded personal entity is replaced by the pull (ADR-0095 §3). */
	readonly skipLocalEdits?: boolean
	/** Envelopes accepted before this attempt, which its write keeps. */
	readonly carried?: readonly Accepted[]
}

/** Steps 1 to 8 of a pull cycle (ADR-0095 §10): local edits, recheck, the membership log, keys, pages and the copy. */
export async function runAttempt(
	session: Session,
	state: EngineState,
	previous: Previous,
	options: AttemptOptions,
): Promise<Attempt | AppError> {
	const skip = options.skipLocalEdits === true
	const f = newFeed(state, depsOf(session))
	const before = localEdits(session.db, readRecords(session.db))
	if (!skip) await feedEdits(f, before)
	await feed(f, { client: "recheck" })
	const accepted = await membershipStep(session, f)
	if (isAppError(accepted)) return accepted
	const me = await meStep(session, f)
	if (me !== undefined) return me
	const pulled = await pullStep(session, f)
	if (isAppError(pulled)) return pulled
	addReviewed(f, previous)
	const copied = copyIfWriting(session, f)
	if (copied !== undefined) return copied
	return {
		feed: f,
		before,
		accepted: [...(options.carried ?? []), ...accepted],
		pulled,
		skipLocalEdits: skip,
	}
}

/** The approve attempt: the local edits, then the approval of every held change (ADR-0095 §8). No network. */
export async function approveAttempt(
	session: Session,
	state: EngineState,
	previous: Previous,
): Promise<Attempt | AppError> {
	const f = newFeed(state, depsOf(session))
	const before = localEdits(session.db, readRecords(session.db))
	await feedEdits(f, before)
	await feed(f, { client: "approve" })
	addReviewed(f, previous)
	const copied = copyIfWriting(session, f)
	if (copied !== undefined) return copied
	return { feed: f, before, accepted: [], pulled: 0, skipLocalEdits: false }
}

async function feedEdits(f: Feed, edits: LocalEdits): Promise<void> {
	for (const edit of edits.edits) {
		await feed(f, {
			client: "edit",
			type: edit.type,
			id: edit.id,
			field: edit.field,
			value: edit.value,
			atMs: edit.atMs,
		})
	}
}

/**
 * Every record stored for review is written again, so the Store's checks retry it (ADR-0095 §6). Each one
 * joins the changed records, so the write knows what to apply.
 */
function addReviewed(f: Feed, previous: Previous): void {
	for (const record of previous.stored.values()) {
		if (record.review === null || record.type.startsWith("sync.")) continue
		f.changed.set(keyOf(record.type, record.id), { type: record.type, id: record.id })
	}
}

/** Before any write that reaches the ledger, the daily copy is made (ADR-0095 §3); a failed copy stops the attempt. */
function copyIfWriting(session: Session, f: Feed): AppError | undefined {
	return f.changed.size > 0 ? ensureDailyCopy(session.home, session.db, session.now()) : undefined
}
