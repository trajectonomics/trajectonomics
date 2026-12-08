import type { Context, Result } from "../command"
import { type AppError, fail, isAppError } from "../errors"
import { PROGRAM_NAME } from "../program-name"
import { ledgerPaths } from "../store/ledger-file"
import type { Store } from "../store/types"
import { withStoreAsync } from "../with-store"
import { type Ambient, type Session, sessionOf } from "./driver/session"
import type { KeysFile } from "./keys/keys-file"
import { readKeys, writeKeys } from "./keys/keys-io"
import { cryptoRandom } from "./random"
import { relayClient } from "./relay/client"

/** The data directory: the one the store opens, and the one the sync keys file lives in (`sync/keys.json`). */
export function dataDirectoryOf(ctx: Context): string {
	return ledgerPaths(ctx.env).directory
}

/** The sync token from `TRAJ_SYNC_TOKEN`, or null when it is unset or empty (ADR-0095 §1). */
export function tokenOf(ctx: Context): string | null {
	const token = ctx.env["TRAJ_SYNC_TOKEN"]
	return token === undefined || token === "" ? null : token
}

/** The first line of standard input, without its line ending; the rest is ignored. A secret never comes from argv (ADR-0095 §1). */
export async function readSecret(ctx: Context): Promise<string> {
	return (await ctx.stdin()).split(/\r?\n/)[0] ?? ""
}

/** The driver's clock: the context's fixed source when there is one, else the machine's, in milliseconds. */
function clockOf(ctx: Context): () => number {
	return () => (ctx.source?.clock() ?? new Date()).getTime()
}

/** The driver's handles over the store's own connection (cli ADR-0095 §3), on the relay at `origin`. */
export function ambientOf(
	ctx: Context,
	store: Store,
	origin: string,
	token: string | null,
): Ambient {
	return {
		home: dataDirectoryOf(ctx),
		db: store.database,
		relay: relayClient({ origin, token }),
		now: clockOf(ctx),
		random: cryptoRandom,
	}
}

/** `sync_not_set_up`: this device has no keys file, so sync was never turned on here. */
export function notSetUp(): AppError {
	return fail("sync_not_set_up", {
		hint: `Run "${PROGRAM_NAME} sync init" on the first device, or "${PROGRAM_NAME} sync join" on another.`,
	})
}

/**
 * Runs a leaf that works with this device's keys (ADR-0095 §1): reads the keys file, opens the store and hands
 * the driver a session. The relay is the origin the keys file stores; `TRAJ_SYNC_TOKEN` overrides the stored token.
 */
export async function withSession<T>(
	ctx: Context,
	work: (session: Session) => Promise<Result<T> | AppError>,
): Promise<Result<T> | AppError> {
	const stored = readKeys(dataDirectoryOf(ctx))
	if (isAppError(stored)) return stored
	if (stored === null) return notSetUp()
	const keys = forgetShownRecoveryKey(ctx, stored)
	return withStoreAsync(ctx, (store) => {
		const ambient = ambientOf(ctx, store, keys.relay, tokenOf(ctx) ?? keys.token)
		return work(sessionOf(ambient, keys))
	})
}

/**
 * The keys without the recovery key `init` showed (ADR-0095 §2). `init` never removes it itself, because a
 * write to a closed or broken stdout fails silently; the first pull, push or approve after it does, so an
 * `init` whose output was lost shows it again when run again. A keys file that cannot be rewritten keeps the
 * key, says so on stderr, and the leaf goes on.
 */
function forgetShownRecoveryKey(ctx: Context, keys: KeysFile): KeysFile {
	if (keys.pendingRecoveryKey === null) return keys
	const forgotten: KeysFile = { ...keys, pendingRecoveryKey: null }
	const failed = writeKeys(dataDirectoryOf(ctx), forgotten)
	if (failed === undefined) return forgotten
	ctx.notify?.(`warning: the recovery key is still in sync/keys.json: ${failed.body.message}`)
	return keys
}
