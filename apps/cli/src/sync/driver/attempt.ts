import type { AppError } from "../../errors"
import type { LocalEdits } from "../store/local-edits"
import { type Part, partOf } from "./attempt-parts"
import {
	addReviewed,
	approveAll,
	copyIfWriting,
	learnAll,
	markDeparted,
	pullAll,
	recheckAll,
} from "./attempt-steps"
import type { Feed } from "./feed"
import type { Loaded } from "./load"
import type { Accepted } from "./log-step"
import type { DepartedSpace, Session } from "./session"

/**
 * What one space's part of an attempt computed, before any write: the state it started from (`loaded`), its engine after the
 * attempt's steps, the local edits its comparison found at the start (`before`, which only the ledger's space has), the
 * envelopes it accepted and the number of changes it pulled.
 */
export type SpaceAttempt = {
	readonly loaded: Loaded
	readonly feed: Feed
	readonly before: LocalEdits
	readonly accepted: readonly Accepted[]
	readonly pulled: number
	readonly departed: DepartedSpace["reason"] | undefined
}

/** What one attempt at a write computed for every space it syncs, in the order the spaces were loaded (ADR-0095 §10). */
export type Attempt = {
	readonly spaces: readonly SpaceAttempt[]
	readonly skipLocalEdits: boolean
}

export type AttemptOptions = {
	/** Joins skip feeding local edits: the seeded personal entity is replaced by the pull (ADR-0095 §3). */
	readonly skipLocalEdits?: boolean
	/** Envelopes accepted before this attempt, which its write keeps. They belong to the ledger's space. */
	readonly carried?: readonly Accepted[]
	/**
	 * Every record of the ledger's space is applied to the ledger's rows, not only the ones this attempt changed. A space that
	 * has just become the ledger holds records it pulled before, which no write has applied yet (ADR-0010, decision 7).
	 */
	readonly reapplyAll?: boolean
}

/**
 * Steps 1 to 8 of a pull cycle (ADR-0095 §10), for every space: the local edits and the recheck, the membership log, the
 * account's keys once, the pages, and the daily copy before a write that reaches the ledger. Each step runs for every space
 * before the next one starts.
 */
export async function runAttempt(
	session: Session,
	loaded: readonly Loaded[],
	options: AttemptOptions,
): Promise<Attempt | AppError> {
	const skip = options.skipLocalEdits === true
	const parts = loaded.map((one) => partOf(session, one))
	await recheckAll(parts, skip)
	const learned = await learnAll(session, parts)
	if (learned !== undefined) return learned
	markDeparted(session, parts)
	const pulled = await pullAll(session, parts)
	if (pulled !== undefined) return pulled
	for (const part of parts)
		addReviewed(part.feed, part.loaded, options.reapplyAll === true && part.loaded.ledger)
	const copied = copyIfWriting(session, parts)
	if (copied !== undefined) return copied
	return { skipLocalEdits: skip, spaces: parts.map((part) => spaceOf(part, options.carried ?? [])) }
}

/** The approve attempt: the local edits, then the approval of every held change in every space (ADR-0095 §8). No network. */
export async function approveAttempt(
	session: Session,
	loaded: readonly Loaded[],
): Promise<Attempt | AppError> {
	const parts = loaded.map((one) => partOf(session, one))
	await approveAll(parts)
	for (const part of parts) addReviewed(part.feed, part.loaded)
	const copied = copyIfWriting(session, parts)
	if (copied !== undefined) return copied
	return { skipLocalEdits: false, spaces: parts.map((part) => spaceOf(part, [])) }
}

/** A space's attempt as the write sees it: for the ledger's space, the carried envelopes come first (ADR-0095 §3). */
function spaceOf(part: Part, carried: readonly Accepted[]): SpaceAttempt {
	return {
		loaded: part.loaded,
		feed: part.feed,
		before: part.before,
		accepted: part.loaded.ledger ? [...carried, ...part.accepted] : part.accepted,
		pulled: part.pulled,
		departed: part.departed,
	}
}
