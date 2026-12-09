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
		readLedger: () => store.ledger(),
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
	const keys = readKeys(dataDirectoryOf(ctx))
	if (isAppError(keys)) return keys
	if (keys === null) return notSetUp()
	const result = await withStoreAsync(ctx, (store) => {
		const ambient = ambientOf(ctx, store, keys.relay, tokenOf(ctx) ?? keys.token)
		return work(sessionOf(ambient, keys))
	})
	if (!isAppError(result)) forgetShownRecoveryKey(ctx, keys)
	return result
}

/**
 * Removes the recovery key `init` showed from the keys file (ADR-0095 §2), once a pull, push or approve has
 * succeeded. `init` never removes it itself, because a write to a closed or broken stdout fails silently, so
 * an `init` whose output was lost shows it again when run again. A leaf that fails, such as a pull on a ledger
 * whose `init` stopped before it printed anything, keeps it. A keys file that cannot be rewritten keeps the
 * key and says so on stderr.
 */
function forgetShownRecoveryKey(ctx: Context, keys: KeysFile): void {
	if (keys.pendingRecoveryKey === null) return
	const failed = writeKeys(dataDirectoryOf(ctx), { ...keys, pendingRecoveryKey: null })
	if (failed !== undefined) {
		ctx.notify?.(`warning: the recovery key is still in sync/keys.json: ${failed.body.message}`)
	}
}
