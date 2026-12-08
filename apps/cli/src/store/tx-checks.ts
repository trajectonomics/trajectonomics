import { type AppError, fail } from "../errors"
import { liveAccount } from "./accounts"
import type { Ctx } from "./context"
import { txByExternalRef, txById } from "./tx-content"
import type { NewTransaction } from "./types"

/** Whether a posting on an archived account is refused (a local write) or allowed (cli ADR-0095 §6: a record from another device). */
export type ArchivedRule = "refuse" | "allow"

function postingAccount(
	ctx: Ctx,
	accountId: string,
	index: number,
	archived: ArchivedRule,
): AppError | undefined {
	const path = `postings.${index}.accountId`
	const account = liveAccount(ctx, accountId)
	if (!account) {
		const reason = "is not a live account of this entity"
		const details = { field: path, value: accountId, reason }
		return fail("UNKNOWN_ACCOUNT", { path, message: `${path}: ${reason}`, details })
	}
	if (account.archivedAt === null || archived === "allow") return undefined
	return fail("account_archived", {
		path,
		message: `Account ${account.name} is archived and accepts no postings.`,
		details: { accountId, archivedAt: account.archivedAt },
	})
}

/**
 * The store's own rules, checked before the core sees the transaction: a linked row names what it
 * is, every posting names a live, unarchived account of this entity, and a link points at an
 * existing transaction. A record from another device passes `archived: "allow"`: archiving stops new
 * local postings, and a transaction written before or beside the archive is history (cli ADR-0095 §6).
 */
export function storeChecks(
	ctx: Ctx,
	input: NewTransaction,
	archived: ArchivedRule = "refuse",
): AppError | undefined {
	if ((input.linkedTo === undefined) !== (input.correctionKind === undefined)) {
		return fail("invalid_input", {
			path: "correctionKind",
			message: "correctionKind: must be set exactly when linkedTo is",
		})
	}
	for (const [index, posting] of input.postings.entries()) {
		const failure = postingAccount(ctx, posting.accountId, index, archived)
		if (failure) return failure
	}
	if (input.linkedTo === undefined || txById(ctx, input.linkedTo)) return undefined
	return fail("invalid_input", {
		path: "linkedTo",
		message: `linkedTo: no transaction ${input.linkedTo} in this entity`,
	})
}

/**
 * A reference another row already holds; an amend's replacement may not reuse one. A row that is
 * rewritten in place (`ownId`) keeps its own reference, so that is no conflict (cli ADR-0095 §7).
 */
export function externalRefTaken(
	ctx: Ctx,
	externalRef: string | undefined,
	ownId?: string,
): AppError | undefined {
	if (externalRef === undefined) return undefined
	const stored = txByExternalRef(ctx, externalRef)
	if (stored === null || stored.id === ownId) return undefined
	return fail("external_ref_conflict", {
		path: "externalRef",
		details: { externalRef, txId: stored.id },
	})
}
