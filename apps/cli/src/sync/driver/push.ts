import type { Database } from "bun:sqlite"
import { type AppError, fail, isAppError } from "../../errors"
import type { Output } from "../engine"
import { relayError } from "../relay/failure"
import { keyOf } from "../store/mapping"
import { pullCycle } from "./cycle"
import { staleOf } from "./fail"
import { type Feed, feed, newFeed } from "./feed"
import { type Loaded, loadEngine } from "./load"
import { saveEngine } from "./save"
import { type CycleSummary, depsOf, type Session } from "./session"
import { clearStaleTooLarge } from "./too-large"
import { pushChangeOf } from "./wire"

/** Most rounds of prepare, push and answer one push leaf runs (ADR-0095 §1). */
export const PUSH_ROUNDS: number = 3

export type PushSummary = {
	readonly pushed: number
	readonly rounds: number
	readonly cycle: CycleSummary
}

/** What the rounds so far have done. */
type Counts = { pushed: number; rounds: number }

/** The records kept for review, with their codes (ADR-0095 §4). */
type Review = Map<string, string[] | null>

/** What a round leads to: another round, the end of the run, or a failure. */
type Step = "again" | "done" | AppError

type PushReply = Awaited<ReturnType<Session["relay"]["push"]>>

/**
 * `sync push` (ADR-0095 §1): a pull cycle, then up to three rounds of prepare, push and answer. A stale
 * answer pulls and goes round again; a round that still has changes after the third is `sync_push_conflict`.
 */
export async function pushLeaf(session: Session): Promise<PushSummary | AppError> {
	const first = await pullCycle(session)
	if (isAppError(first)) return first
	const counts: Counts = { pushed: 0, rounds: 0 }
	for (;;) {
		const step = await pushRound(session, counts)
		if (isAppError(step)) return step
		if (step === "done") break
	}
	const last = await pullCycle(session)
	if (isAppError(last)) return last
	return { pushed: counts.pushed, rounds: counts.rounds, cycle: last }
}

/** One round: the changes to send are prepared, sent, and the relay's answer is applied. */
async function pushRound(session: Session, counts: Counts): Promise<Step> {
	const loaded = await loadEngine(session.db, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	const f = newFeed(loaded.state, depsOf(session))
	const prepared = await feed(f, { client: "prepare-push" })
	if (prepared.problem !== undefined) return problemFailure(prepared.problem)
	const review = tooLargeOf(prepared)
	clearStaleTooLarge(loaded.stored, review)
	const changes = prepared.push?.changes ?? []
	if (changes.length === 0) {
		if (review.size === 0) return "done"
		return after(session.db, f, loaded, review, "done")
	}
	if (counts.rounds === PUSH_ROUNDS) return fail("sync_push_conflict")
	counts.rounds += 1
	const reply = await session.relay.push(f.state.spaceId, changes.map(pushChangeOf))
	if (reply.ok) counts.pushed += changes.length
	return answer(session, f, loaded, review, reply)
}

/** Applies the relay's answer to the round, saves it, and gives the step that follows. */
async function answer(
	session: Session,
	f: Feed,
	loaded: Loaded,
	review: Review,
	reply: PushReply,
): Promise<Step> {
	if (reply.ok) {
		await feed(f, { relay: "push-accepted", seqs: reply.body.seqs })
		return after(session.db, f, loaded, review, "again")
	}
	const stale = staleOf(reply)
	if (stale === undefined) return relayError(reply)
	await feed(f, { relay: "push-stale", stale })
	const saved = await saveEngine(session.db, f.state, loaded, { review })
	if (isAppError(saved)) return saved
	const cycle = await pullCycle(session)
	return isAppError(cycle) ? cycle : "again"
}

/** Saves the round's engine state and review, then gives `step`, unless the save fails. */
async function after(
	db: Database,
	f: Feed,
	loaded: Loaded,
	review: Review,
	step: Step,
): Promise<Step> {
	const saved = await saveEngine(db, f.state, loaded, { review })
	return isAppError(saved) ? saved : step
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

/** An engine problem the prepare step names, as the failure a caller sees. */
function problemFailure(problem: string): AppError {
	if (problem === "not-set-up") return fail("sync_not_set_up")
	if (problem === "no-epoch-key") return fail("sync_keys_missing")
	return fail("sync_self_check_failed")
}
