import { isAdministrator, memberOf, replayLog, resignTargets } from "@trajectonomics/sync-core"
import { type AppError, isAppError } from "../../errors"
import { dropResignOwed, readResignOwed } from "../store/resign-owed"
import { type Loaded, loadSpace } from "./load"
import { type ResignedDuty, resignEntry } from "./resign"
import { depsOf, type Session } from "./session"
import { spacesToSync } from "./spaces"

/**
 * Runs the re-signs owed on every space this device syncs (cli ADR-0095 §10), in entry order per space. An owed
 * item runs only when its entry is held, this account wrote it, it still owes a re-sign, and this account still
 * administers the space at the head; a finished re-sign is dropped, and any other item is dropped as never
 * landed or no longer this account's to run. A space its owner deleted runs none: its items are dropped with no
 * relay call (#1554, item 7). A failed re-sign stops the run and keeps its item.
 */
export async function runDuties(session: Session): Promise<readonly ResignedDuty[] | AppError> {
	const duties: ResignedDuty[] = []
	for (const spaceId of spacesToSync(session.db)) {
		const ran = await dutiesInSpace(session, spaceId, duties)
		if (isAppError(ran)) return ran
	}
	return duties
}

async function dutiesInSpace(
	session: Session,
	spaceId: string,
	duties: ResignedDuty[],
): Promise<AppError | undefined> {
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	for (const item of readResignOwed(session.db, spaceId)) {
		if (!owedRun(loaded, session.keys.accountId, item.n)) {
			dropResignOwed(session.db, spaceId, item.n)
			continue
		}
		const summary = await resignEntry(session, spaceId, item)
		if (isAppError(summary)) return summary
		dropResignOwed(session.db, spaceId, item.n)
		duties.push({ spaceId, ...summary })
	}
	return undefined
}

function owedRun(loaded: Loaded, me: string, n: number): boolean {
	if (loaded.state.deleted) return false
	const logState = loaded.state.logState
	const entry = loaded.state.entries.find((candidate) => candidate.n === n)
	if (entry === undefined || entry.author !== me) return false
	const role = memberOf(logState, me)?.role
	if (role === undefined || !isAdministrator(role)) return false
	const before = replayLog(loaded.state.entries.slice(0, n), { spaceId: logState.space_id })
	return before.ok && resignTargets(before.state, entry).length > 0
}
