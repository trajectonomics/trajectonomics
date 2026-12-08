import { type AppError, fail, isAppError } from "../errors"
import { yearFailure } from "../year"
import type { Ctx } from "./context"
import { iso } from "./ids"
import { insertPostings, validateRow } from "./transactions"
import { externalRefTaken, storeChecks } from "./tx-checks"
import { postingsOf, txById } from "./tx-content"
import { laterRefusals } from "./tx-later"
import type { NewAmendment, NewTransaction, TxAmended, TxRow } from "./types"

/**
 * The row the original becomes: the replacement's date and postings, under the original's own link
 * and kind, so a correction stays a correction. The memo and the reference are the replacement's when
 * it names them and the original's otherwise, so a rewrite in place never drops the bank reference an
 * import's idempotency rests on (cli ADR-0095 §7).
 */
function rowFor(original: TxRow, replacement: NewTransaction): NewTransaction {
	const memoText = replacement.memo ?? original.memo
	const refText = replacement.externalRef ?? original.externalRef
	const memo = memoText === null ? {} : { memo: memoText }
	const externalRef = refText === null ? {} : { externalRef: refText }
	const link =
		original.linkedTo === null || original.correctionKind === null
			? {}
			: { linkedTo: original.linkedTo, correctionKind: original.correctionKind }
	return {
		date: replacement.date,
		postings: replacement.postings,
		...memo,
		...externalRef,
		...link,
	}
}

/** Writes the new values under the original's id, with the next version and its postings replaced. */
function rewrite(ctx: Ctx, id: string, row: NewTransaction): void {
	const now = iso(ctx.clock())
	ctx.db.run(
		`UPDATE tx SET date = ?1, memo = ?2, external_ref = ?3, updated_at = ?4, version = version + 1
		WHERE id = ?5`,
		[row.date, row.memo ?? null, row.externalRef ?? null, now, id],
	)
	ctx.db.run("DELETE FROM posting WHERE tx_id = ?1", [id])
	insertPostings(ctx, id, row.postings)
}

/**
 * An amend in a synced ledger rewrites the original in place: the same id, a new version and the
 * replacement's content (cli ADR-0095 §7). It runs the checks `tx add` runs, ADR-0078's included, and
 * a refusal rolls the whole write back.
 */
export function amendInPlace(ctx: Ctx, original: TxRow, input: NewAmendment): TxAmended | AppError {
	// A reversal cancels the transaction it links to, so new postings under it would leave that one
	// marked cancelled by postings that no longer cancel it. A void undoes a reversal cleanly.
	if (original.correctionKind === "reversal") {
		return fail("invalid_input", {
			path: "id",
			message: "This transaction reverses another one; void it instead of amending it.",
		})
	}
	// No reversal is written, so the reversal date is not used; a date outside the years is refused.
	const year = input.voidDate === undefined ? null : yearFailure(input.voidDate, "voidDate")
	if (year !== null) return year
	const conflict = externalRefTaken(ctx, input.replacement.externalRef, original.id)
	if (conflict) return conflict
	const row = rowFor(original, input.replacement)
	validateRow(ctx, original.id, row)
	const failure = storeChecks(ctx, row)
	if (failure) return failure
	rewrite(ctx, original.id, row)
	const tx = txById(ctx, original.id)!
	const postings = postingsOf(ctx, original.id)
	// The ledger is read without this id, so the later-balance check sees the new version only.
	const refused = laterRefusals(ctx, [{ index: 0, added: { status: "added", tx, postings } }])
	if (isAppError(refused)) return refused
	return refused[0]?.error ?? { status: "amended_in_place", tx, postings }
}
