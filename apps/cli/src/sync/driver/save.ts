import type { Database } from "bun:sqlite"
import { type AppError, fail } from "../../errors"
import type { EngineState } from "../engine"
import { storedRev } from "../store/tables"
import type { Extra, Previous } from "./persist"
import { persistEngine } from "./persist"
import { immediate } from "./tx"

/**
 * Persists an engine's state in one immediate transaction, for a write that changes no ledger row (a push's
 * answer, a stale push, a review, the genesis). Nothing is re-compared: only the sync tables change. A save whose
 * rev is no longer the stored one would overwrite another run's state, so it writes nothing and gives `sync_busy`
 * (ADR-0095 §5). Its push, if the relay took one, is sent again later and its echo is a no-op.
 */
export async function saveEngine(
	db: Database,
	state: EngineState,
	previous: Previous,
	extra: Extra,
): Promise<AppError | undefined> {
	return immediate(db, async () => {
		if (storedRev(db, state.spaceId) !== previous.rev) {
			return { commit: false, value: fail("sync_busy") }
		}
		persistEngine(db, state, previous, extra)
		return { commit: true, value: undefined }
	})
}
