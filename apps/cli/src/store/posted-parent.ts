import { type AppError, fail } from "../errors"
import type { Ctx } from "./context"

const HINT = "Move the postings onto a leaf account, or choose another parent."

/**
 * A parent that already has Postings cannot gain a child. The child would make it a Header Account
 * that still holds those Postings, and the next read of the Ledger throws `NON_LEAF_ACCOUNT`
 * (ledger ADR-0003). The refusal is the row's, at `parent`, before the insert.
 */
export function refusePostedParent(ctx: Ctx, parentId: string | undefined): AppError | undefined {
	if (parentId === undefined) return undefined
	const parent = ctx.db
		.query<{ name: string }, [string]>(
			"SELECT name FROM account WHERE id = ?1 AND deleted_at IS NULL",
		)
		.get(parentId)
	if (!parent) return undefined
	// Postings of a tombstoned transaction do not count (cli ADR-0095 §6).
	const posted = ctx.db
		.query(
			`SELECT 1 FROM posting p JOIN tx t ON t.id = p.tx_id
			WHERE p.account_id = ?1 AND t.deleted_at IS NULL LIMIT 1`,
		)
		.get(parentId)
	if (!posted) return undefined
	return fail("NON_LEAF_ACCOUNT", {
		path: "parent",
		message: `parent: "${parent.name}" already has postings and cannot become a header account`,
		hint: HINT,
		details: { field: "parent", value: parentId, reason: "already has postings" },
	})
}
