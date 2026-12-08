import type { SqlDb } from "../../sql/db"
import { createSqlStorage } from "../../sql/storage"
import { ensureObjectSchema } from "../object-schema"
import { EPOCH, SPACE_OBJECT_TABLES, tableExists, writeState } from "../object-state"
import { finishAccountRestore, finishSpaceRestore } from "../restore"
import { rearm } from "./alarm"
import type { Env } from "./env"
import { guardOf, readGuard } from "./guard-client"

/** The WebSocket close code for a service restart: a device reconnects and sees the new generation. */
const RESTART = 1012

/** The object's name, which is its space or account id. */
export function nameOf(ctx: DurableObjectState): string {
	const name = ctx.id.name
	if (name === undefined) throw new Error("an object needs its id as its name")
	return name
}

/**
 * Finishes a space's restore before it serves (relay ADR 0002, decision 10): when its guard holds a marker and its
 * tables exist, the space takes the new generation and epoch, every live socket closes with 1012, the guard's
 * marker is cleared and the alarm is set again. Without a marker, nothing changes.
 */
export async function finishSpaceRestoreOf(
	ctx: DurableObjectState,
	env: Env,
	db: SqlDb,
	spaceId: string,
): Promise<void> {
	const { marker, epoch } = await readGuard(env, "space", spaceId)
	if (marker === null) return
	if (!tableExists(db, "spaces")) {
		// Restored to before the space existed: keep the epoch, so a space created again stamps past the old one.
		const transaction = <T>(fn: () => T): T => ctx.storage.transactionSync(fn)
		ensureObjectSchema(ctx.storage.sql, transaction, SPACE_OBJECT_TABLES)
		writeState(db, EPOCH, epoch)
		await guardOf(env, "space", spaceId).clear()
		return
	}
	ctx.storage.transactionSync(() =>
		finishSpaceRestore(db, createSqlStorage(db), spaceId, marker, epoch, Date.now()),
	)
	closeLiveSockets(ctx)
	await guardOf(env, "space", spaceId).clear()
	await rearm(ctx, db)
}

/** Finishes an account's restore before it serves: its generation is renewed, and it holds the keys when it has a bundle. */
export async function finishAccountRestoreOf(
	ctx: DurableObjectState,
	env: Env,
	db: SqlDb,
	accountId: string,
): Promise<void> {
	const { marker } = await readGuard(env, "account", accountId)
	if (marker === null) return
	ctx.storage.transactionSync(() => finishAccountRestore(db, accountId, marker))
	await guardOf(env, "account", accountId).clear()
}

/** Every live socket closes with 1012, so a device reconnects and sees the new generation. */
export function closeLiveSockets(ctx: DurableObjectState): void {
	for (const socket of ctx.getWebSockets()) {
		try {
			socket.close(RESTART, "restored")
		} catch {
			// A socket already closing throws; that must never stop a restore once its bookmark is armed.
		}
	}
}
