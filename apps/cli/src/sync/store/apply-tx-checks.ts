import type { Database } from "bun:sqlite"
import { validateTransaction } from "@trajectonomics/core/ledger"
import { isAppError } from "../../errors"
import { chartOf } from "../../store/chart"
import type { Ctx } from "../../store/context"
import { PERSONAL_ENTITY_ID } from "../../store/ids"
import type { TxRow } from "../../store/rows"
import { storeChecks } from "../../store/tx-checks"
import { txByExternalRef } from "../../store/tx-content"
import { liveCorrection } from "../../store/tx-corrections"
import { laterRefusals } from "../../store/tx-later"
import type { NewPosting, NewTransaction } from "../../store/types"
import type { TxParts } from "./mapping"
import { refuse, refuseWith } from "./refusal"

/** The store's input for a transaction, built from the row the record became. */
function inputOf({ tx, postings }: TxParts): NewTransaction {
	const legs: NewPosting[] = postings.map((p) => ({
		accountId: p.accountId,
		amount: p.amount,
		currency: p.currency,
		...(p.dimensions === null ? {} : { dimensions: p.dimensions }),
	}))
	return {
		date: tx.date,
		postings: legs,
		...(tx.memo === null ? {} : { memo: tx.memo }),
		...(tx.linkedTo === null ? {} : { linkedTo: tx.linkedTo }),
		...(tx.correctionKind === null ? {} : { correctionKind: tx.correctionKind }),
		...(tx.externalRef === null ? {} : { externalRef: tx.externalRef }),
	}
}

/**
 * A live transaction passes the store's own checks, then the core's validation (cli ADR-0095 §6). An
 * archived account is allowed: archiving stops new local postings, not another device's history.
 */
export function checkLive(ctx: Ctx, parts: TxParts): void {
	const input = inputOf(parts)
	const refused = storeChecks(ctx, input, "allow")
	if (refused !== undefined) refuseWith(refused)
	const linked = parts.tx.linkedTo === null ? {} : { linkedTo: parts.tx.linkedTo }
	validateTransaction(
		{ id: parts.tx.id, date: parts.tx.date, postings: input.postings, ...linked },
		chartOf(ctx),
	)
}

function accountExists(db: Database, id: string): boolean {
	return (
		db
			.query("SELECT 1 FROM account WHERE id = ?1 AND entity_id = ?2")
			.get(id, PERSONAL_ENTITY_ID) !== null
	)
}

function txExists(db: Database, id: string): boolean {
	return (
		db.query("SELECT 1 FROM tx WHERE id = ?1 AND entity_id = ?2").get(id, PERSONAL_ENTITY_ID) !==
		null
	)
}

/**
 * A tombstone keeps its postings, so the accounts and the link it names must exist for the foreign
 * keys, and the correction fields must agree as they do for a live row. A transaction that a live
 * correction still cancels is refused as a void refuses it, `already_corrected` (cli ADR-0095 §7):
 * the pass loop tries it again once that correction is tombstoned too. Nothing else is checked: a
 * deleted transaction is out of every balance.
 */
export function checkDeleted(ctx: Ctx, { tx, postings }: TxParts): void {
	if ((tx.linkedTo === null) !== (tx.correctionKind === null)) refuse("invalid_input")
	for (const posting of postings) {
		if (!accountExists(ctx.db, posting.accountId)) refuse("UNKNOWN_ACCOUNT")
	}
	if (tx.linkedTo !== null && !txExists(ctx.db, tx.linkedTo)) refuse("invalid_input")
	if (liveCorrection(ctx, tx.id) !== null) refuse("already_corrected")
}

/** An external reference is unique in the entity, tombstones included: the index keeps it. */
export function checkExternalRef(ctx: Ctx, tx: TxRow): void {
	if (tx.externalRef === null) return
	const other = txByExternalRef(ctx, tx.externalRef)
	if (other !== null && other.id !== tx.id) refuse("external_ref_conflict")
}

/**
 * The later-balance check (cli ADR-0078) over the rows a live transaction leaves. The write is already
 * in place, and the check leaves out this row's old version, so it sees the ledger as it will be.
 */
export function checkLaterBalances(ctx: Ctx, { tx, postings }: TxParts): void {
	const refused = laterRefusals(ctx, [{ index: 0, added: { status: "added", tx, postings } }])
	if (isAppError(refused)) refuseWith(refused)
	const [first] = refused
	if (first !== undefined) refuseWith(first.error)
}
