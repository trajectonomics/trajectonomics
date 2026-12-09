import { type AppError, fail, isAppError } from "../../errors"
import { readSpace } from "../store/tables"
import { type Attempt, type AttemptOptions, runAttempt } from "./attempt"
import { commitAttempt } from "./commit"
import { detachSpace, housekeep } from "./detach"
import { followLedgerPointer } from "./ledger-move"
import { type Loaded, loadSpaces } from "./load"
import { type CycleSummary, type DepartedSpace, depsOf, type Session } from "./session"
import { joinedSpaceIds } from "./spaces"
import { startPendingSpaces } from "./start-space"

/** Most times a write is tried again after another writer changed the ledger during the pull (ADR-0095 §5). */
export const MAX_ATTEMPTS: number = 3

/**
 * Runs attempts until one commits: each attempt starts from `start`, which loads every space, and a write that finds a space
 * or the ledger changed is tried again from the start. After `MAX_ATTEMPTS` the run gives `sync_busy`, which is retryable.
 */
export async function attemptUntilCommitted(
	session: Session,
	start: () => Promise<readonly Loaded[] | AppError>,
	attemptOf: (loaded: readonly Loaded[]) => Promise<Attempt | AppError>,
): Promise<CycleSummary | AppError> {
	for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
		const loaded = await start()
		if (isAppError(loaded)) return loaded
		const run = await attemptOf(loaded)
		if (isAppError(run)) return run
		const done = await commitAttempt(session, run)
		if (done === "retry") continue
		if (isAppError(done)) return done
		return { ...done, attempts: attempt }
	}
	return fail("sync_busy")
}

/**
 * A pull cycle (ADR-0095 §10 and §11): housekeeps, starts the named spaces this device does not hold yet, follows the
 * ledger pointer, loads every space, pulls, and writes what changed, retrying if the ledger moved. A space the log
 * shows this account departed is committed with no pull, then detached; housekeeping at the end finishes a space
 * another device already detached. Both housekeepings judge "before this cycle" by the joined spaces held at entry.
 */
export async function pullCycle(
	session: Session,
	options: AttemptOptions = {},
): Promise<CycleSummary | AppError> {
	const joinedBefore = new Set(joinedSpaceIds(session.db))
	const first = await housekeep(session, joinedBefore)
	if (isAppError(first)) return first
	const departed = [...first]
	const started = await startPendingSpaces(session)
	if (isAppError(started)) return started
	followLedgerPointer(session.db, session.keys)
	const cycle = await attemptUntilCommitted(
		session,
		() => loadSpaces(session.db, session.keys, depsOf(session)),
		(loaded) => runAttempt(session, loaded, options),
	)
	if (isAppError(cycle)) return cycle
	const finished = await finishCycle(session, cycle, departed, joinedBefore)
	if (isAppError(finished)) return finished
	return { ...cycle, departed }
}

/** After a committed cycle: housekeeps again (a demotion the log just taught this device takes the ledger home), detaches the spaces the log departed, then housekeeps once more. */
async function finishCycle(
	session: Session,
	cycle: CycleSummary,
	departed: DepartedSpace[],
	joinedBefore: ReadonlySet<string>,
): Promise<AppError | undefined> {
	const afterCycle = await housekeep(session, joinedBefore)
	if (isAppError(afterCycle)) return afterCycle
	departed.push(...afterCycle)
	for (const gone of cycle.departed) {
		if (departed.some((reported) => reported.spaceId === gone.spaceId)) continue
		if (readSpace(session.db, gone.spaceId) === null) continue
		const detached = await detachSpace(session, gone.spaceId, gone.reason)
		if (isAppError(detached)) return detached
		departed.push(gone)
	}
	const last = await housekeep(session, joinedBefore)
	if (isAppError(last)) return last
	departed.push(...last)
	return undefined
}
