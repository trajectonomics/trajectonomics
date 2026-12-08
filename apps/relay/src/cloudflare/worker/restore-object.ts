import { toHex } from "@trajectonomics/sync-core"
import type { SqlDb } from "../../sql/db"
import { createSqlStorage } from "../../sql/storage"
import { ensureObjectSchema } from "../object-schema"
import { EPOCH, SPACE_OBJECT_TABLES, tableExists, writeState } from "../object-state"
import { finishAccountRestore, finishSpaceRestore } from "../restore"
import { rearm } from "./alarm"
import { type Env, workerRandom } from "./env"
import { type GuardKind, guardOf, readGuard } from "./guard-client"

/** The WebSocket close code for a service restart: a device reconnects and sees the new generation. */
const RESTART = 1012

/** What a restore answers: the new restore count, or that point-in-time recovery is not available here. */
export type RestoreAnswer = { readonly epoch: number } | { readonly unsupported: true }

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

/**
 * The admin restore: a bookmark for `at` is kept, then the guard records a marker with a new generation, and the object
 * aborts after it answers. Recovery that is not available (local development) writes nothing.
 */
export async function beginRestoreOf(
	ctx: DurableObjectState,
	env: Env,
	kind: GuardKind,
	at: number,
): Promise<RestoreAnswer> {
	let bookmark: string
	try {
		bookmark = await ctx.storage.getBookmarkForTime(at)
	} catch {
		return { unsupported: true }
	}
	const epoch = await guardOf(env, kind, nameOf(ctx)).begin(toHex(workerRandom(16)))
	await ctx.storage.onNextSessionRestoreBookmark(bookmark)
	abortAfterAnswer(ctx)
	return { epoch }
}

/** The test hook: the guard records a marker with a new generation, with no bookmark, and the object aborts. */
export async function markRestoredOf(
	ctx: DurableObjectState,
	env: Env,
	kind: GuardKind,
): Promise<{ readonly epoch: number }> {
	const epoch = await guardOf(env, kind, nameOf(ctx)).begin(toHex(workerRandom(16)))
	abortAfterAnswer(ctx)
	return { epoch }
}

/** Every live socket closes with 1012, so a device reconnects and sees the new generation. */
function closeLiveSockets(ctx: DurableObjectState): void {
	for (const socket of ctx.getWebSockets()) socket.close(RESTART, "restored")
}

/**
 * Closes the live sockets with 1012 and aborts the object once the answer has gone out. The abort drops hibernated
 * sockets with an abnormal close, so the 1012 goes first; the next request constructs the object and finishes the restore.
 */
function abortAfterAnswer(ctx: DurableObjectState): void {
	closeLiveSockets(ctx)
	setTimeout(() => ctx.abort("restore"), 0)
}
