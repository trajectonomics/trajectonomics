import type { Database } from "bun:sqlite"
import type { Ctx } from "../../store/context"
import { newId, PERSONAL_ENTITY_ID } from "../../store/ids"
import type { Clock } from "../../store/types"

/**
 * The Store's context over the database a sync write goes through: the personal entity, the clock
 * the write reads once, and the Store's own id source (cli ADR-0095 §6).
 */
export function syncContext(db: Database, clock: Clock): Ctx {
	return { db, clock, newId, entityId: PERSONAL_ENTITY_ID }
}
