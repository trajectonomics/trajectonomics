import type { AppError } from "../../errors"
import { approveAttempt } from "./attempt"
import { attemptUntilCommitted } from "./cycle"
import { loadSpaces } from "./load"
import { type CycleSummary, depsOf, type Session } from "./session"

/** `sync approve` (ADR-0095 §8): applies every held change of every space, with no network, under the same write as a pull. */
export async function approveHeld(session: Session): Promise<CycleSummary | AppError> {
	return attemptUntilCommitted(
		session,
		() => loadSpaces(session.db, session.keys, depsOf(session)),
		(loaded) => approveAttempt(session, loaded),
	)
}
