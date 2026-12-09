import type { Ctx } from "./context"

/**
 * Whether this ledger is turned on for sync: its `sync_device` row exists (cli ADR-0095 §7). The
 * store reads the row itself, because `src/sync/*` builds on the store and never the reverse.
 */
export function syncOn(ctx: Ctx): boolean {
	return ctx.db.query("SELECT 1 FROM sync_device WHERE id = 1").get() !== null
}
