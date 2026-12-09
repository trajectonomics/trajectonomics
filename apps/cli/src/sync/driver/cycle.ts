import { type AppError, fail, isAppError } from "../../errors"
import { type Attempt, type AttemptOptions, runAttempt } from "./attempt"
import { commitAttempt } from "./commit"
import { followLedgerPointer } from "./ledger-move"
import { type Loaded, loadSpaces } from "./load"
import { type CycleSummary, depsOf, type Session } from "./session"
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
 * A pull cycle (ADR-0095 §10): starts the named spaces this device does not hold yet, follows the ledger pointer, loads
 * every space, pulls, and writes what changed, retrying if the ledger moved.
 */
export async function pullCycle(
	session: Session,
	options: AttemptOptions = {},
): Promise<CycleSummary | AppError> {
	const started = await startPendingSpaces(session)
	if (isAppError(started)) return started
	followLedgerPointer(session.db, session.keys)
	return attemptUntilCommitted(
		session,
		() => loadSpaces(session.db, session.keys, depsOf(session)),
		(loaded) => runAttempt(session, loaded, options),
	)
}
