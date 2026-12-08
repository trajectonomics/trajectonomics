import type { Database } from "bun:sqlite"
import { accountFieldRefusal } from "../../store/account-fields"
import { chartFrom, chartRows } from "../../store/chart"
import type { Ctx } from "../../store/context"
import { PERSONAL_ENTITY_ID } from "../../store/ids"
import { refusePostedParent } from "../../store/posted-parent"
import type { AccountRow } from "../../store/rows"
import { refuse, refuseWith } from "./refusal"

/** A live account of the personal entity, other than this one, already has the name. */
function nameTakenByOther(db: Database, name: string, id: string): boolean {
	return (
		db
			.query(
				`SELECT 1 FROM account WHERE entity_id = ?1 AND name = ?2 AND deleted_at IS NULL
				AND id <> ?3 LIMIT 1`,
			)
			.get(PERSONAL_ENTITY_ID, name, id) !== null
	)
}

/**
 * The checks a live account passes, in the order `createAccountIn` runs them (cli ADR-0095 §6): its
 * fields, a free live name, a parent that holds no postings (when the parent changed), and the
 * chart with this account in it. The chart throws the core's rejection, which the caller maps.
 */
export function checkLive(ctx: Ctx, row: AccountRow, before: AccountRow | null): void {
	const fields = accountFieldRefusal({ name: row.name, type: row.type, currency: row.currency })
	if (fields !== undefined) refuseWith(fields)
	if (nameTakenByOther(ctx.db, row.name, row.id)) refuse("account_name_taken")
	const parentChanged = before === null || before.parentId !== row.parentId
	if (row.parentId !== null && parentChanged) {
		const posted = refusePostedParent(ctx, row.parentId)
		if (posted !== undefined) refuseWith(posted)
	}
	const parent = row.parentId === null ? {} : { parentId: row.parentId }
	chartFrom(
		ctx,
		chartRows(ctx).filter((account) => account.id !== row.id),
		{ id: row.id, type: row.type, currency: row.currency, entityId: ctx.entityId, ...parent },
	)
}

/**
 * A tombstone of an account needs that no live transaction posts to it and no live account is its
 * child (cli ADR-0016, ADR-0095 §6). Postings of a tombstoned transaction do not count.
 */
export function checkTombstone(db: Database, id: string): void {
	const used = db
		.query(
			`SELECT 1 FROM posting p JOIN tx t ON t.id = p.tx_id
			WHERE p.account_id = ?1 AND t.deleted_at IS NULL LIMIT 1`,
		)
		.get(id)
	if (used !== null) refuse("account-in-use")
	const children = db
		.query("SELECT 1 FROM account WHERE parent_id = ?1 AND deleted_at IS NULL LIMIT 1")
		.get(id)
	if (children !== null) refuse("account-has-children")
}
