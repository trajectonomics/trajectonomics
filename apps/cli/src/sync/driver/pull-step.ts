import type { AppError } from "../../errors"
import { relayError } from "../relay/failure"
import { refusedByRelay } from "./fail"
import { type Feed, feed } from "./feed"
import { generationChanged } from "./log-step"
import type { Session } from "./session"
import { pullWire } from "./wire"

/** Changes asked for per page (ADR-0095 §1). */
export const PULL_LIMIT: number = 200

/** Most pages a pull asks for in a row when the relay's generation moves under it. */
const MAX_GENERATION_RESTARTS = 3

/** What a pull has done so far: the changes the relay sent, and the generation restarts it has made. */
type Run = { pulled: number; restarts: number }

/**
 * Pulls every page after the cursor the engine holds, feeding each one (ADR-0095 §4). A page of a new
 * generation is not fed: the engine resets its cursor to 0 and the pull starts again. Returns the number of
 * changes the relay sent.
 */
export async function pullStep(session: Session, f: Feed): Promise<number | AppError> {
	const run: Run = { pulled: 0, restarts: 0 }
	for (;;) {
		const step = await pullPage(session, f, run)
		if (step === "done") return run.pulled
		if (step !== "again") return step
	}
}

/** Requests the page after the cursor and feeds it. Gives "again" while the pull goes on, "done" at its last page. */
async function pullPage(session: Session, f: Feed, run: Run): Promise<"again" | "done" | AppError> {
	const cursor = f.state.highestSeq
	const reply = await session.relay.pull(f.state.spaceId, cursor, PULL_LIMIT)
	if (!reply.ok) return relayError(reply)
	if (generationChanged(f.state.generation, reply.generation)) {
		run.restarts += 1
		if (run.restarts > MAX_GENERATION_RESTARTS) {
			return refusedByRelay("The sync relay changed its generation on every page.")
		}
		await feed(f, { relay: "generation", generation: reply.generation })
		return "again"
	}
	await feed(f, { relay: "generation", generation: reply.generation })
	run.pulled += reply.body.changes.length
	const out = await feed(f, { relay: "pull", response: pullWire(reply.body) })
	if (out.verdicts.some((verdict) => verdict.problem === "rolled-back")) {
		return refusedByRelay("The sync relay answered from before a change this device holds.")
	}
	if (out.verdicts.some((verdict) => verdict.problem === "bad-cursor")) {
		return refusedByRelay(
			"The sync relay answered with a cursor that does not match the changes it sent.",
		)
	}
	if (!reply.body.more) return "done"
	if (f.state.highestSeq === cursor) {
		return refusedByRelay("The sync relay sent a page that did not move the cursor.")
	}
	return "again"
}
