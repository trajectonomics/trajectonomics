import { toHex } from "@trajectonomics/sync-core"
import type { CoreResponse } from "../../core/index"
import { type Env, workerRandom } from "./env"
import { type GuardKind, guardOf } from "./guard-client"
import { closeLiveSockets, nameOf } from "./restore-object"

/**
 * What an admin restore answers: the new restore count; a refusal because point-in-time recovery is not available
 * here, with Cloudflare's reason; or that a restore is already under way on this object.
 */
export type RestoreAnswer =
	| { readonly epoch: number }
	| { readonly unsupported: true; readonly detail: string }
	| { readonly busy: true }

/**
 * The in-memory flag an object sets before its first await, so no call runs between a restore's start and its abort
 * (root ADR 0002, decision 11). It lives in memory only: the abort discards it with the object.
 */
export type RestoreGate = { restoring: boolean }

/** The answer for a call while the object is closed for a restore: the device retries after it reconnects. */
export function restoringAnswer(): CoreResponse {
	return { status: 503, body: { error: "restoring" } }
}

/** A membership delivery or a count throws while the object is closed, so the space's outbox retries it later. */
export function assertOpen(gate: RestoreGate): void {
	if (gate.restoring) throw new Error("the account is restoring")
}

/**
 * The admin restore: the gate closes first, then the guard records a marker with a new generation and the bookmark for
 * `at` is kept, and the object aborts after it answers. A bookmark that cannot be had writes nothing.
 */
export async function beginRestoreOf(
	ctx: DurableObjectState,
	env: Env,
	kind: GuardKind,
	at: number,
	gate: RestoreGate,
): Promise<RestoreAnswer> {
	if (gate.restoring) return { busy: true }
	gate.restoring = true
	let begun = false
	try {
		let bookmark: string
		try {
			bookmark = await ctx.storage.getBookmarkForTime(at)
		} catch (error) {
			gate.restoring = false
			return { unsupported: true, detail: messageOf(error) }
		}
		const epoch = await guardOf(env, kind, nameOf(ctx)).begin(toHex(workerRandom(16)))
		begun = true
		await ctx.storage.onNextSessionRestoreBookmark(bookmark)
		abortAfterAnswer(ctx, gate, 0)
		return { epoch }
	} catch (error) {
		gate.restoring = false
		if (begun) await guardOf(env, kind, nameOf(ctx)).clear()
		throw error
	}
}

/**
 * The test hook: the guard records a marker with a new generation, with no bookmark. The object stays closed for
 * `holdMs` after it answers, then aborts.
 */
export async function markRestoredOf(
	ctx: DurableObjectState,
	env: Env,
	kind: GuardKind,
	holdMs: number,
	gate: RestoreGate,
): Promise<RestoreAnswer> {
	if (gate.restoring) return { busy: true }
	gate.restoring = true
	let epoch: number
	try {
		epoch = await guardOf(env, kind, nameOf(ctx)).begin(toHex(workerRandom(16)))
	} catch (error) {
		gate.restoring = false
		throw error
	}
	abortAfterAnswer(ctx, gate, holdMs)
	return { epoch }
}

/**
 * Closes the live sockets with 1012, then aborts the object once the answer has gone out. The abort drops hibernated
 * sockets with an abnormal close, so the 1012 goes first; the next request constructs the object and finishes the restore.
 */
function abortAfterAnswer(ctx: DurableObjectState, gate: RestoreGate, holdMs: number): void {
	closeLiveSockets(ctx)
	// waitUntil keeps the object resident for the hold: a bare timer would let it be evicted, and a restarted object
	// would finish the restore before its first call, so the gate would never be seen.
	ctx.waitUntil(
		new Promise<void>((done) => setTimeout(done, holdMs)).then(() => {
			gate.restoring = false
			ctx.abort("restore")
		}),
	)
}

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error)
}
