import { LedgerValidationError } from "@trajectonomics/core/ledger"
import { type AppError, fail, isAppError } from "../errors"
import { createAccountIn, getAccount } from "./accounts"
import type { Ctx } from "./context"
import { write } from "./guard"
import { dotPath, ledgerFailure } from "./ledger-errors"
import { resolveParent } from "./parent"
import { appendAll, readFor } from "./tx-planned"
import type {
	AccountBatchPlanner,
	AccountBatchWrite,
	AccountCreated,
	NewAccountRef,
	WriteOptions,
} from "./types"

/** A message that leads with its own path follows the path when the caller renames it. */
function messageAt(message: string, from: string | undefined, to: string): string {
	if (from === undefined || from === to) return message
	const prefix = `${from}: `
	return message.startsWith(prefix) ? `${to}: ${message.slice(prefix.length)}` : message
}

/** Rebuilds a refusal so its path names the caller's own input, keeping its cause. */
export function at(error: AppError, path: string): AppError {
	return fail(error.body.code, {
		message: messageAt(error.body.message, error.body.path, path),
		path,
		...(error.body.hint === undefined ? {} : { hint: error.body.hint }),
		...(error.body.details === undefined ? {} : { details: error.body.details }),
		cause: error,
	})
}

/** One row's parent resolution, insert and refusal rewrite, all inside the caller's transaction. */
function insertRow(
	ctx: Ctx,
	input: NewAccountRef,
	pathFor: (index: number, field: string) => string,
	index: number,
): { created: AccountCreated; parentId: string | undefined } | AppError {
	const parentId = resolveParent(input.parent, (ref) => getAccount(ctx, ref))
	if (isAppError(parentId)) return at(parentId, pathFor(index, parentId.body.path ?? "parent"))
	let outcome: AccountCreated | AppError
	try {
		outcome = createAccountIn(ctx, {
			name: input.name,
			type: input.type,
			currency: input.currency,
			...(parentId === undefined ? {} : { parentId }),
		})
	} catch (error) {
		if (!(error instanceof LedgerValidationError)) throw error
		const field = dotPath(error.field)
		return ledgerFailure(error, pathFor(index, field === "parentId" ? "parent" : field))
	}
	return isAppError(outcome)
		? at(outcome, pathFor(index, outcome.body.path ?? "name"))
		: { created: outcome, parentId }
}

function insertAll(
	ctx: Ctx,
	inputs: readonly NewAccountRef[],
	pathFor: (index: number, field: string) => string,
): { created: AccountCreated[]; parents: (string | undefined)[] } | AppError {
	const created: AccountCreated[] = []
	const parents: (string | undefined)[] = []
	for (const [index, input] of inputs.entries()) {
		const inserted = insertRow(ctx, input, pathFor, index)
		if (isAppError(inserted)) return inserted
		created.push(inserted.created)
		parents.push(inserted.parentId)
	}
	return { created, parents }
}

/**
 * One IMMEDIATE transaction creates every account in listed order, then plans the valuations
 * against the Ledger those inserts left. A refusal of any row, of the plan or of an append rolls
 * everything back (ADR-0019); the plan sees the parent ids this write resolved.
 */
export function createAccountsWithValues<T>(
	ctx: Ctx,
	inputs: readonly NewAccountRef[],
	pathFor: (index: number, field: string) => string,
	plan: AccountBatchPlanner<T>,
	options: WriteOptions = {},
): AccountBatchWrite<T> | AppError {
	return write(
		ctx.db,
		() => {
			const rows = insertAll(ctx, inputs, pathFor)
			if (isAppError(rows)) return rows
			const read = readFor(ctx)
			if (isAppError(read)) return read
			const planned = plan(rows.created, rows.parents)(read)
			if (isAppError(planned)) return planned
			const written = appendAll(ctx, planned.writes)
			return isAppError(written) ? written : { ...rows, value: planned.value, written }
		},
		options,
	)
}
