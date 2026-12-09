import { memberOf } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import type { Output, WireChange } from "../engine"
import { keyOf } from "../store/mapping"
import { pullCycle } from "./cycle"
import { runDuties } from "./duties"
import { type Feed, feed, newFeed } from "./feed"
import type { Loaded } from "./load"
import { loadSpace } from "./load"
import { after, answer, type Review, type Step } from "./push-answer"
import type { ResignedDuty } from "./resign"
import { type CycleSummary, depsOf, type Session } from "./session"
import { spacesToSync } from "./spaces"
import { clearStaleTooLarge } from "./too-large"
import { pushChangeOf } from "./wire"

/** Most rounds of prepare, push and answer one push leaf runs in one space (ADR-0095 §1). */
export const PUSH_ROUNDS: number = 3

export type PushSummary = {
	readonly pushed: number
	readonly rounds: number
	readonly duties: readonly ResignedDuty[]
	readonly cycle: CycleSummary
}

/** What the rounds so far have done: the changes sent, and the rounds each space has run. */
type Counts = { pushed: number; rounds: Map<string, number> }

/** One prepared round: its feed, the space it was loaded from, the review codes it kept, and the changes it sends. */
type Round = {
	readonly f: Feed
	readonly loaded: Loaded
	readonly review: Review
	readonly changes: readonly WireChange[]
}

/**
 * `sync push` (ADR-0095 §1): a pull cycle, then, for each space, up to three rounds of prepare, push and answer. A stale
 * answer pulls and goes round again; a round that still has changes after a space's third is `sync_push_conflict`.
 */
export async function pushLeaf(session: Session): Promise<PushSummary | AppError> {
	const first = await pullCycle(session)
	if (isAppError(first)) return first
	const duties = await runDuties(session)
	if (isAppError(duties)) return duties
	if (duties.some((duty) => duty.resigned > 0)) {
		const again = await pullCycle(session)
		if (isAppError(again)) return again
	}
	const counts: Counts = { pushed: 0, rounds: new Map() }
	const failure = await roundsInEverySpace(session, counts)
	if (failure !== undefined) return failure
	const last = await pullCycle(session)
	if (isAppError(last)) return last
	return { pushed: counts.pushed, rounds: roundsOf(counts), duties, cycle: last }
}

/** Runs rounds in each space still pending, in turn, until every space is done or one round fails. */
async function roundsInEverySpace(session: Session, counts: Counts): Promise<AppError | undefined> {
	const pending = new Set(spacesToSync(session.db))
	while (pending.size > 0) {
		for (const spaceId of [...pending]) {
			const step = await pushRound(session, spaceId, counts)
			if (isAppError(step)) return step
			if (step === "done") pending.delete(spaceId)
		}
	}
	return undefined
}

/**
 * One round in one space: its changes are prepared, then sent, or the space is done when it has none to send. A deleted
 * space is done at once: nothing is prepared for it and no relay call is made.
 */
async function pushRound(session: Session, spaceId: string, counts: Counts): Promise<Step> {
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	// A space its owner deleted makes no relay call (#1554, item 7).
	if (loaded.state.deleted) return "done"
	// A reader may not push (relay ADR 0001, decision 4), so its device record stays local and the space is done.
	if (memberOf(loaded.state.logState, session.keys.accountId)?.role === "reader") return "done"
	const f = newFeed(loaded.state, depsOf(session))
	const prepared = await feed(f, { client: "prepare-push" })
	if (prepared.problem !== undefined) return problemFailure(prepared.problem)
	const review = tooLargeOf(prepared)
	clearStaleTooLarge(loaded.stored, review)
	const round: Round = { f, loaded, review, changes: prepared.push?.changes ?? [] }
	if (round.changes.length === 0) {
		return review.size === 0 ? "done" : after(session.db, f, loaded, review, "done")
	}
	return send(session, spaceId, counts, round)
}

/** Sends a round's changes to the space's relay and answers them. Each space has at most `PUSH_ROUNDS` rounds. */
async function send(
	session: Session,
	spaceId: string,
	counts: Counts,
	round: Round,
): Promise<Step> {
	const rounds = counts.rounds.get(spaceId) ?? 0
	if (rounds === PUSH_ROUNDS) return fail("sync_push_conflict")
	counts.rounds.set(spaceId, rounds + 1)
	const reply = await session.relay.push(round.f.state.spaceId, round.changes.map(pushChangeOf))
	if (reply.ok) counts.pushed += round.changes.length
	return answer(session, round.f, round.loaded, round.review, reply)
}

/** A record too large for the relay is kept for review with its code (ADR-0095 §4). */
function tooLargeOf(out: Output): Review {
	return new Map(
		(out.review ?? []).map((item): [string, string[]] => [
			keyOf(item.type, item.id),
			[item.problem],
		]),
	)
}

/** The rounds every space ran, added up. */
function roundsOf(counts: Counts): number {
	return [...counts.rounds.values()].reduce((sum, rounds) => sum + rounds, 0)
}

/** An engine problem the prepare step names, as the failure a caller sees. */
function problemFailure(problem: string): AppError {
	if (problem === "not-set-up") return fail("sync_not_set_up")
	if (problem === "no-epoch-key") return fail("sync_keys_missing")
	return fail("sync_self_check_failed")
}
