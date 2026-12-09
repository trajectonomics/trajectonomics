import { type AppError, isAppError } from "../../errors"
import type { ResignOwed } from "../store/tables"
import { loadForResign, type Progress, type Round, scanPhase } from "./resign-prepare"
import { pushPhase } from "./resign-push"
import type { Session } from "./session"

/** What one entry's re-sign did: how many it re-signed, skipped as pending, and found unreadable. */
export type ResignSummary = {
	readonly entry: number
	readonly resigned: number
	readonly skipped: number
	readonly unreadable: number
}

/** One space's completed re-sign duty, as `sync push` reports it. */
export type ResignedDuty = ResignSummary & { readonly spaceId: string }

/**
 * Re-signs, for one owed entry, every change its targets authored before the entry (cli ADR-0095 §10): scans the
 * relay, checks each candidate, re-encrypts and signs it under the current epoch with the entry as its cause, and
 * pushes it in batches. A stale answer rescans what is left and a wrong epoch reloads the space, at most three
 * retry rounds in all; a change the relay refuses for cause is dropped, unless this account no longer administers
 * the space, when the rest counts unreadable and the re-sign is done. It is idempotent: a re-signed change's
 * author is now this account, so a rerun's scan drops it.
 */
export async function resignEntry(
	session: Session,
	spaceId: string,
	item: ResignOwed,
): Promise<ResignSummary | AppError> {
	const progress: Progress = { resigned: 0, done: new Set(), dead: new Set(), rounds: 0, rest: 0 }
	let counts = { skipped: 0, unreadable: 0 }
	let round: Round | undefined
	for (;;) {
		const step = await resignStep(session, spaceId, item, round, progress, counts)
		if (isAppError(step)) return step
		round = step.round
		counts = step.counts
		if (step.done) return summaryOf(item.n, progress, counts)
	}
}

type Step = {
	readonly done: boolean
	readonly round: Round | undefined
	readonly counts: { readonly skipped: number; readonly unreadable: number }
}

async function resignStep(
	session: Session,
	spaceId: string,
	item: ResignOwed,
	round: Round | undefined,
	progress: Progress,
	counts: { skipped: number; unreadable: number },
): Promise<Step | AppError> {
	const ensured = await ensureRound(session, spaceId, item, round)
	if (isAppError(ensured)) return ensured
	if (ensured === "done") return { done: true, round, counts }
	const scanned = await scanPhase(session, spaceId, item, ensured, progress)
	if (isAppError(scanned)) return scanned
	const scannedCounts = { skipped: scanned.skipped, unreadable: scanned.unreadable }
	const pushed = await pushPhase(session, spaceId, scanned.sealed, progress)
	if (isAppError(pushed)) return pushed
	return outcomeOf(pushed, ensured, scannedCounts)
}

function outcomeOf(
	pushed: "done" | "rescan" | "reload" | "demoted",
	round: Round,
	counts: { skipped: number; unreadable: number },
): Step {
	if (pushed === "done" || pushed === "demoted") return { done: true, round, counts }
	return { done: false, round: pushed === "reload" ? undefined : round, counts }
}

async function ensureRound(
	session: Session,
	spaceId: string,
	item: ResignOwed,
	round: Round | undefined,
): Promise<Round | "done" | AppError> {
	if (round !== undefined) return round
	const loaded = await loadForResign(session, spaceId, item.n)
	if (isAppError(loaded)) return loaded
	return loaded.targets.length === 0 ? "done" : loaded
}

function summaryOf(
	entry: number,
	progress: Progress,
	counts: { skipped: number; unreadable: number },
): ResignSummary {
	return {
		entry,
		resigned: progress.resigned,
		skipped: counts.skipped,
		unreadable: counts.unreadable + progress.dead.size + progress.rest,
	}
}
