import type { Database } from "bun:sqlite"
import { type AppError, isAppError } from "../../errors"
import { relayError } from "../relay/failure"
import { pullCycle } from "./cycle"
import { staleOf } from "./fail"
import { type Feed, feed } from "./feed"
import type { Loaded } from "./load"
import { saveEngine } from "./save"
import type { Session } from "./session"

/** The records kept for review, with their codes (ADR-0095 §4). */
export type Review = Map<string, string[] | null>

/** What a round leads to: another round, the end of its space, or a failure. */
export type Step = "again" | "done" | AppError

/** The relay's answer to a push. */
export type PushReply = Awaited<ReturnType<Session["relay"]["push"]>>

/** Applies the relay's answer to the round, saves it, and gives the step that follows. */
export async function answer(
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
export async function after(
	db: Database,
	f: Feed,
	loaded: Loaded,
	review: Review,
	step: Step,
): Promise<Step> {
	const saved = await saveEngine(db, f.state, loaded, { review })
	return isAppError(saved) ? saved : step
}
