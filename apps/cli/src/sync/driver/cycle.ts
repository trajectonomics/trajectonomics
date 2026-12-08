import { type AppError, fail, isAppError } from "../../errors"
import type { EngineState } from "../engine"
import { type Attempt, type AttemptOptions, runAttempt } from "./attempt"
import { commitAttempt } from "./commit"
import { type Loaded, loadEngine } from "./load"
import { type CycleSummary, depsOf, type Session } from "./session"

/** Most times a write is tried again after another writer changed the ledger during the pull (ADR-0095 §5). */
export const MAX_ATTEMPTS: number = 3

/**
 * Runs attempts until one commits: each attempt starts from `start`, and a write that finds the ledger changed
 * is tried again from the start. After `MAX_ATTEMPTS` the run gives `sync_busy`, which is retryable.
 */
export async function attemptUntilCommitted(
	session: Session,
	start: () => Promise<Loaded | AppError>,
	attemptOf: (state: EngineState, loaded: Loaded) => Promise<Attempt | AppError>,
): Promise<CycleSummary | AppError> {
	for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
		const loaded = await start()
		if (isAppError(loaded)) return loaded
		const run = await attemptOf(loaded.state, loaded)
		if (isAppError(run)) return run
		const done = await commitAttempt(session, run, loaded)
		if (done === "retry") continue
		if (isAppError(done)) return done
		return { ...done, attempts: attempt }
	}
	return fail("sync_busy")
}

/** A pull cycle (ADR-0095 §10): loads the engine, pulls, and writes what changed, retrying if the ledger moved. */
export async function pullCycle(
	session: Session,
	options: AttemptOptions = {},
): Promise<CycleSummary | AppError> {
	return attemptUntilCommitted(
		session,
		() => loadEngine(session.db, session.keys, depsOf(session)),
		(state, loaded) => runAttempt(session, state, loaded, options),
	)
}
