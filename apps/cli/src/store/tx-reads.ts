import type { AppError } from "../errors"
import { liveOnly, POSTING_COLUMNS, POSTING_ORDER, TX_COLUMNS, TX_ORDER } from "./columns"
import type { Ctx } from "./context"
import { read } from "./guard"
import { parsePosting, txByIdWithDeleted } from "./tx-content"
import { whereOf } from "./tx-filter"
import type { PostingRow, PostingSort, TxFilter, TxRow, TxSort } from "./types"

/**
 * The transactions of the entity that match the filter, live ones only unless tombstones were
 * asked for. A tombstoned transaction (cli ADR-0095 §7) is listed by the export and the restore
 * alone, so every total and listing a person reads skips it.
 */
export function listTransactions(
	ctx: Ctx,
	options: { sort: TxSort; includeDeleted?: boolean } & TxFilter,
): TxRow[] | AppError {
	const where = whereOf(options)
	return read(ctx.db, () =>
		ctx.db
			.query<TxRow, string[]>(
				`SELECT ${TX_COLUMNS} FROM tx WHERE entity_id = ? ${liveOnly(options.includeDeleted)}
				${where.sql}
				ORDER BY ${TX_ORDER[options.sort]}`,
			)
			.all(ctx.entityId, ...where.params),
	)
}

/** The transaction with this id in the personal entity, tombstoned or not, or null (cli ADR-0095 §7). */
export function getTransaction(ctx: Ctx, id: string): TxRow | null | AppError {
	return read(ctx.db, () => txByIdWithDeleted(ctx, id))
}

/** The postings of the matching transactions; a tombstoned transaction's only when asked for. */
export function listPostings(
	ctx: Ctx,
	options: { sort: PostingSort; filter?: TxFilter; includeDeleted?: boolean },
): PostingRow[] | AppError {
	const where = whereOf(options.filter ?? {})
	return read(ctx.db, () =>
		ctx.db
			.query<Parameters<typeof parsePosting>[0], string[]>(
				`SELECT ${POSTING_COLUMNS} FROM posting
				WHERE tx_id IN (SELECT id FROM tx WHERE entity_id = ? ${liveOnly(options.includeDeleted)}
				${where.sql})
				ORDER BY ${POSTING_ORDER[options.sort]}`,
			)
			.all(ctx.entityId, ...where.params)
			.map(parsePosting),
	)
}
