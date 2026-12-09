import { replayLog, resignTargets, toHex } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import type { ResignOwed } from "../store/tables"
import { readPending } from "../store/tables-queue"
import { type Loaded, loadSpace } from "./load"
import { classifyChanges } from "./resign-classify"
import { formerKeysOf, scanSpace } from "./resign-scan"
import { type SealContext, type SealedChange, sealChanges } from "./resign-seal"
import { depsOf, type Session } from "./session"
import { authorOf } from "./shared"

/** A re-sign's progress across its rescans: pushed, refused for good, and retry rounds used. */
export type Progress = {
	resigned: number
	done: Set<string>
	dead: Set<string>
	rounds: number
	rest: number
}

/** One loading of the space for a re-sign: its state, the entry's targets, and their former keys. */

export type Round = {
	readonly loaded: Loaded
	readonly targets: readonly string[]
	readonly formerKeys: ReadonlyMap<string, Uint8Array>
}

/** The sealed changes of one scan, with its skipped and unreadable counts. */
export type Scanned = {
	readonly sealed: readonly SealedChange[]
	readonly skipped: number
	readonly unreadable: number
}

/** Loads the space and works out whom entry `n` re-signs, and the keys those targets last signed with before it. */
export async function loadForResign(
	session: Session,
	spaceId: string,
	n: number,
): Promise<Round | AppError> {
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	const entry = loaded.state.entries.find((candidate) => candidate.n === n)
	if (entry === undefined) {
		return fail("sync_entry_refused", {
			message: `The space's log holds no entry ${n} to re-sign under.`,
		})
	}
	const before = replayLog(loaded.state.entries.slice(0, n), { spaceId })
	if (!before.ok) {
		return fail("sync_entry_refused", {
			message: `The space's log before entry ${n} does not replay: ${before.problem}.`,
		})
	}
	const targets = resignTargets(before.state, entry)
	return {
		loaded,
		targets,
		formerKeys: formerKeysOf(loaded.state.entries.slice(0, n), spaceId, targets),
	}
}

/** Scans the relay, classifies what it holds for the targets, and seals what is ready. */
export async function scanPhase(
	session: Session,
	spaceId: string,
	item: ResignOwed,
	round: Round,
	progress: Progress,
): Promise<Scanned | AppError> {
	const scanned = await scanSpace(session, spaceId, new Set(round.targets), item.cutoff)
	if (isAppError(scanned)) return scanned
	const fresh = scanned.filter((change) => {
		const blind = toHex(change.blind_id)
		return !progress.done.has(blind) && !progress.dead.has(blind)
	})
	const classified = classifyChanges({
		spaceId,
		n: item.n,
		knownHeads: round.loaded.state.knownHeads,
		pendingSeqs: new Set(readPending(session.db, spaceId).map((pending) => pending.seq)),
		formerKeys: round.formerKeys,
		keys: round.loaded.state.keys,
		changes: fresh,
	})
	const ctx = sealContextOf(session, round)
	if (isAppError(ctx)) return ctx
	const sealed = sealChanges(ctx, classified.ready, item.n)
	if (isAppError(sealed)) return sealed
	return {
		sealed: sealed.sealed,
		skipped: classified.skipped,
		unreadable: classified.unreadable + sealed.unreadable,
	}
}

function sealContextOf(session: Session, round: Round): SealContext | AppError {
	const logState = round.loaded.state.logState
	const keys = round.loaded.state.keys.get(logState.epoch)
	if (keys === undefined) return fail("sync_missing_epoch_key")
	return {
		spaceId: round.loaded.state.spaceId,
		epoch: logState.epoch,
		head: logState.head,
		keys,
		signerSeed: authorOf(session.keys).signingSeed,
		author: session.keys.accountId,
		random: session.random,
	}
}
