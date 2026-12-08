import type { Database } from "bun:sqlite"
import type { AppError } from "../../errors"
import type { EngineState } from "../engine"
import type { Extra, Previous } from "./persist"
import { persistEngine } from "./persist"
import { immediate } from "./tx"

/**
 * Persists an engine's state in one immediate transaction, for a write that changes no ledger row (a push's
 * answer, a stale push, a review, the genesis). Nothing is re-compared: only the sync tables change.
 */
export async function saveEngine(
	db: Database,
	state: EngineState,
	previous: Previous,
	extra: Extra,
): Promise<AppError | undefined> {
	return immediate(db, async () => {
		persistEngine(db, state, previous, extra)
		return { commit: true, value: undefined }
	})
}
