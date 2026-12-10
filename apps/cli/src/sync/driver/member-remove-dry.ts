import { compareUtf8 } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { readPending } from "../store/tables-queue"
import { pullCycle } from "./cycle"
import { loadSpace } from "./load"
import { classifyChanges } from "./resign-classify"
import { formerKeysOf, scanSpace } from "./resign-scan"
import { depsOf, type Session } from "./session"

/** What `sync remove --dry-run` found: the records the re-sign would vouch for, and what it would skip. */
export type RemoveDryRun = {
	readonly spaceId: string
	readonly accountId: string
	readonly dryRun: true
	readonly records: readonly {
		readonly type: string
		readonly id: string
		readonly deleted: boolean
	}[]
	readonly skipped: number
	readonly unreadable: number
}

/** Pulls, scans and classifies what the re-sign would vouch for, and writes nothing. */
export async function dryRun(
	session: Session,
	spaceId: string,
	accountId: string,
): Promise<RemoveDryRun | AppError> {
	const pulled = await pullCycle(session)
	if (isAppError(pulled)) return pulled
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	if (loaded.state.deleted) return fail("sync_space_deleted")
	const state = loaded.state
	const n = state.logState.n + 1
	const scanned = await scanSpace(session, spaceId, new Set([accountId]), state.highestSeq)
	if (isAppError(scanned)) return scanned
	const classified = classifyChanges({
		spaceId,
		n,
		knownHeads: state.knownHeads,
		pendingSeqs: new Set(readPending(session.db, spaceId).map((pending) => pending.seq)),
		formerKeys: formerKeysOf(state.entries.slice(0, n), spaceId, [accountId]),
		keys: state.keys,
		changes: scanned,
	})
	const records = classified.ready
		.map((item) => {
			const deleted = item.plain.fields["deleted"]
			return {
				type: item.plain.type,
				id: item.plain.id,
				deleted: Array.isArray(deleted) && deleted[0] === true,
			}
		})
		.sort((a, b) => compareUtf8(a.type, b.type) || compareUtf8(a.id, b.id))
	return {
		spaceId,
		accountId,
		dryRun: true,
		records,
		skipped: classified.skipped,
		unreadable: classified.unreadable,
	}
}
