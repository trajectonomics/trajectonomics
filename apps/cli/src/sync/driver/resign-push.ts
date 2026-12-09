import { toHex } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { relayError } from "../relay/failure"
import { pullCycle } from "./cycle"
import { staleOf } from "./fail"
import { batchesOf } from "./resign-batch"
import type { Progress } from "./resign-prepare"
import { causeRefused, problemOf } from "./resign-refusal"
import type { SealedChange } from "./resign-seal"
import type { Session } from "./session"

/** What pushing the batches decided: done, a rescan or reload to retry, or demoted mid-re-sign. */
export type Signal = "done" | "rescan" | "reload" | "demoted"

type BatchOutcome = "accepted" | Signal | AppError
type PushFailure = Extract<Awaited<ReturnType<Session["relay"]["push"]>>, { readonly ok: false }>

/** A refused batch's next step: resend it changed, retry from a signal, or fail. */
type Refused =
	| { readonly batch: readonly SealedChange[] }
	| { readonly signal: Exclude<Signal, "done"> }
	| AppError

/** Pushes the sealed batches in turn; a stale or wrong-epoch answer asks for a rescan or reload instead. */
export async function pushPhase(
	session: Session,
	spaceId: string,
	sealed: readonly SealedChange[],
	progress: Progress,
): Promise<Signal | AppError> {
	const batches = batchesOf(sealed)
	for (const [at, batch] of batches.entries()) {
		const later = batches.slice(at + 1).reduce((sum, rest) => sum + rest.length, 0)
		const outcome = await pushBatch(session, spaceId, batch, progress, later)
		if (outcome !== "accepted") return outcome
	}
	return "done"
}

async function pushBatch(
	session: Session,
	spaceId: string,
	first: readonly SealedChange[],
	progress: Progress,
	later: number,
): Promise<BatchOutcome> {
	let batch = [...first]
	while (batch.length > 0) {
		const reply = await session.relay.push(
			spaceId,
			batch.map((item) => item.push),
		)
		if (reply.ok) {
			for (const item of batch) progress.done.add(toHex(item.push.blind_id))
			progress.resigned += batch.length
			return "accepted"
		}
		const refused = await refusalOutcome(session, spaceId, batch, reply, progress, later)
		if (isAppError(refused)) return refused
		if ("signal" in refused) return refused.signal
		batch = [...refused.batch]
	}
	return "accepted"
}

async function refusalOutcome(
	session: Session,
	spaceId: string,
	batch: readonly SealedChange[],
	reply: PushFailure,
	progress: Progress,
	later: number,
): Promise<Refused> {
	if (staleOf(reply) !== undefined) return retrySignal(progress, "rescan")
	const problem = problemOf(reply)
	if (problem === "wrong-epoch") return wrongEpoch(session, progress)
	return otherRefusal(session, spaceId, batch, reply, progress, later, problem)
}

async function wrongEpoch(session: Session, progress: Progress): Promise<Refused> {
	const pulled = await pullCycle(session)
	if (isAppError(pulled)) return pulled
	return retrySignal(progress, "reload")
}

async function otherRefusal(
	session: Session,
	spaceId: string,
	batch: readonly SealedChange[],
	reply: PushFailure,
	progress: Progress,
	later: number,
	problem: string | null,
): Promise<Refused> {
	if (problem === "cause-refused") {
		const handled = await causeRefused(session, spaceId, batch, reply, progress, later)
		if (isAppError(handled)) return handled
		return handled === "demoted" ? { signal: "demoted" } : { batch: handled }
	}
	if (reply.code === "sync_relay_refused" && reply.status === 422)
		return fail("sync_resign_refused")
	return relayError(reply)
}

function retrySignal(progress: Progress, signal: "rescan" | "reload"): Refused {
	progress.rounds += 1
	return progress.rounds > 3 ? fail("sync_push_conflict") : { signal }
}
