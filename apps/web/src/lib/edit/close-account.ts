/**
 * The `close-account` Edit: archives one account by the id the Snapshot holds, never by its name
 * ([ADR 0052](../../../docs/adr/0052-the-dashboard-adds-and-closes-accounts.md)). `traj account close`
 * takes a name or an id; the page sends an id, so a newer account of the same name cannot be closed by
 * mistake.
 */
import { z } from "zod"

/** An account id as the ledger states it. */
export const accountId = z
	.string()
	.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)

/** The Edit: one account to archive. Strict: an unknown field is refused. */
export const closeAccountSchema = z.strictObject({
	kind: z.literal("close-account"),
	account: accountId,
})

export type CloseAccountEdit = z.infer<typeof closeAccountSchema>
