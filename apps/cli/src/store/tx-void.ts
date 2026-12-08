import { type AppError, fail } from "../errors"
import { yearFailure } from "../year"
import type { Ctx } from "./context"
import { write } from "./guard"
import { iso } from "./ids"
import { syncOn } from "./sync-on"
import { insertTransaction } from "./transactions"
import { storeChecks } from "./tx-checks"
import { postingsOf, txById, txByIdWithDeleted } from "./tx-content"
import { liveCorrection } from "./tx-corrections"
import { reversalOf } from "./tx-reverse"
import type { TxRow, TxVoided, TxWritten, WriteOptions } from "./types"

const NEEDS_DATE = "A void writes a reversal in this ledger, and a reversal needs its date."

/**
 * Sets the row's tombstone in a synced ledger (cli ADR-0095 §7): its postings are kept and no
 * reversal is written. The checks a void runs today still apply, so a posting to an archived account
 * is refused and nothing is written.
 */
function deleteInPlace(ctx: Ctx, original: TxRow): TxWritten<"deleted"> | AppError {
	const failure = storeChecks(ctx, reversalOf(ctx, original, original.date))
	if (failure) return failure
	const now = iso(ctx.clock())
	ctx.db.run(
		"UPDATE tx SET deleted_at = ?1, updated_at = ?1, version = version + 1 WHERE id = ?2",
		[now, original.id],
	)
	return {
		status: "deleted",
		tx: txByIdWithDeleted(ctx, original.id)!,
		postings: postingsOf(ctx, original.id),
	}
}

/** Appends the original's postings with every sign flipped, linked to it (ADR-0016). */
function reverseOriginal(ctx: Ctx, original: TxRow, date: string): TxWritten<"voided"> | AppError {
	const reversal = reversalOf(ctx, original, date)
	const failure = storeChecks(ctx, reversal)
	if (failure) return failure
	const added = insertTransaction(ctx, reversal)
	return { status: "voided", tx: added.tx, postings: added.postings }
}

/** One void's outcome, decided inside the write: the lookup, the date, then the sync rule. */
function voidOf(ctx: Ctx, id: string, date: string | undefined): TxVoided | AppError {
	const original = txById(ctx, id)
	if (!original) return { status: "not_found" }
	// A correction already stands, so a retry reports it before the reversal is built.
	const correction = liveCorrection(ctx, original.id)
	if (correction) {
		return { status: "already_corrected", tx: correction, postings: postingsOf(ctx, correction.id) }
	}
	const year = date === undefined ? null : yearFailure(date, "date")
	if (year !== null) return year
	if (syncOn(ctx)) return deleteInPlace(ctx, original)
	if (date === undefined) return fail("invalid_input", { path: "date", message: NEEDS_DATE })
	return reverseOriginal(ctx, original, date)
}

/**
 * Voids one transaction. Without sync it appends a reversal dated `date`, which it needs; with sync
 * on, it deletes the row in place and does not use `date`, though a date given is still checked.
 * A correction already standing is reported without a write (ADR-0021).
 */
export function voidTransaction(
	ctx: Ctx,
	id: string,
	input: { date?: string },
	options: WriteOptions = {},
): TxVoided | AppError {
	return write(ctx.db, () => voidOf(ctx, id, input.date), options)
}
