import type { AppError } from "../errors"
import { accountFieldRefusal } from "./account-fields"
import { chartOf } from "./chart"
import { ACCOUNT_COLUMNS, ACCOUNT_ORDER, liveOnly } from "./columns"
import type { Ctx } from "./context"
import { read, write } from "./guard"
import { iso } from "./ids"
import { refusePostedParent } from "./posted-parent"
import type {
	AccountCreated,
	AccountRow,
	AccountSort,
	ListOptions,
	NewAccount,
	WriteOptions,
} from "./types"

/** The live (non-tombstoned) account with this id in the entity, if any. */
export function liveAccount(ctx: Ctx, id: string): AccountRow | null {
	return ctx.db
		.query<AccountRow, [string, string]>(
			`SELECT ${ACCOUNT_COLUMNS} FROM account
			WHERE id = ?1 AND entity_id = ?2 AND deleted_at IS NULL`,
		)
		.get(id, ctx.entityId)
}

function liveByName(ctx: Ctx, name: string): AccountRow | null {
	return ctx.db
		.query<AccountRow, [string, string]>(
			`SELECT ${ACCOUNT_COLUMNS} FROM account
			WHERE entity_id = ?1 AND name = ?2 AND deleted_at IS NULL`,
		)
		.get(ctx.entityId, name)
}

/**
 * The non-tombstoned account this id or name names. An id is read first, then a name, so the two
 * never compete (ADR-0018); archived accounts still resolve, because history keeps them (ADR-0016).
 */
export function getAccount(ctx: Ctx, idOrName: string): AccountRow | null | AppError {
	return read(ctx.db, () => liveAccount(ctx, idOrName) ?? liveByName(ctx, idOrName))
}

function insert(ctx: Ctx, input: NewAccount): AccountRow {
	const at = ctx.clock()
	const id = ctx.newId(at)
	const parent = input.parentId === undefined ? {} : { parentId: input.parentId }
	const { type, currency } = input
	chartOf(ctx, { id, type, currency, entityId: ctx.entityId, ...parent })
	ctx.db.run(
		`INSERT INTO account (id, entity_id, name, type, currency, parent_id, version, created_at,
		updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?7)`,
		[id, ctx.entityId, input.name, type, currency, input.parentId ?? null, iso(at)],
	)
	return liveAccount(ctx, id)!
}

/** One insert and its checks, without a transaction of its own; `write` or the batch owns that. */
export function createAccountIn(ctx: Ctx, input: NewAccount): AccountCreated | AppError {
	const refused = accountFieldRefusal(input)
	if (refused) return refused
	const taken = liveByName(ctx, input.name)
	if (taken) return { status: "name_taken", account: taken }
	const posted = refusePostedParent(ctx, input.parentId)
	if (posted) return posted
	return { status: "created", account: insert(ctx, input) }
}

export function createAccount(
	ctx: Ctx,
	input: NewAccount,
	options: WriteOptions = {},
): AccountCreated | AppError {
	return write(ctx.db, () => createAccountIn(ctx, input), options)
}

export function listAccounts(ctx: Ctx, options: ListOptions<AccountSort>): AccountRow[] | AppError {
	return read(ctx.db, () =>
		ctx.db
			.query<AccountRow, [string]>(
				`SELECT ${ACCOUNT_COLUMNS} FROM account WHERE entity_id = ?1
				${liveOnly(options.includeDeleted)} ORDER BY ${ACCOUNT_ORDER[options.sort]}`,
			)
			.all(ctx.entityId),
	)
}

/** Direct children of one account, by name; archived children stay, tombstones never appear. */
export function listChildAccounts(ctx: Ctx, parentId: string): AccountRow[] | AppError {
	return read(ctx.db, () =>
		ctx.db
			.query<AccountRow, [string, string]>(
				`SELECT ${ACCOUNT_COLUMNS} FROM account
				WHERE entity_id = ?1 AND parent_id = ?2 AND deleted_at IS NULL
				ORDER BY ${ACCOUNT_ORDER.name}`,
			)
			.all(ctx.entityId, parentId),
	)
}
