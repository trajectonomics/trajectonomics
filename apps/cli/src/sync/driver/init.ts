import type { Random } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import type { KeysFile } from "../keys/keys-file"
import { readKeys, writeKeys } from "../keys/keys-io"
import { unlockWithPassword } from "../keys/unlock"
import { parseRelayOrigin } from "../relay/origin"
import { syncEnabled } from "../store/tables"
import { seedOnce, startGenesis } from "./init-genesis"
import { newKeys } from "./init-keys"
import { createSpace, putBundle } from "./init-relay"
import { type PushSummary, pushLeaf } from "./push"
import { type Ambient, type Session, sessionOf } from "./session"

/** `sync init` (ADR-0095 §1 and §2): what the command gives the driver. */
export type InitInput = Ambient & {
	readonly relayOrigin: string
	readonly token: string | null
	readonly password: string
	readonly random: Random
}

/** What `init` did. `recoveryKey` is shown once; `forgetRecoveryKey` removes it from the keys file after it is shown. */
export type InitResult = {
	readonly accountId: string
	readonly spaceId: string
	readonly deviceId: string
	readonly pushed: PushSummary
	readonly seeded: boolean
	readonly recoveryKey: string | null
	readonly forgetRecoveryKey: () => AppError | undefined
}

/**
 * Turns sync on for a ledger, resumably (ADR-0095 §2): the keys file is written before anything is sent, a
 * rerun reuses it, and each step is safe to repeat. Without a keys file, a ledger whose sync state exists has
 * lost its keys, so `init` refuses rather than make a second space.
 */
export async function initSync(input: InitInput): Promise<InitResult | AppError> {
	const origin = parseRelayOrigin(input.relayOrigin)
	if (isAppError(origin)) return origin
	const keys = await keysOf(input, origin)
	if (isAppError(keys)) return keys
	const session = sessionOf(input, keys)
	const generation = await putAndCreate(session)
	if (isAppError(generation)) return generation
	if (!syncEnabled(input.db)) {
		const started = await startGenesis(session, generation)
		if (started !== undefined) return started
	}
	const pushed = await pushLeaf(session)
	if (isAppError(pushed)) return pushed
	const seeded = await seedOnce(session)
	if (isAppError(seeded)) return seeded
	return resultOf(input, keys, pushed, seeded)
}

/**
 * The keys this run uses: the keys file a rerun reads, once its password unlocks it, or keys made now. A ledger
 * with sync state and no keys file has lost them, which is `sync_keys_missing`.
 */
async function keysOf(input: InitInput, origin: string): Promise<KeysFile | AppError> {
	const existing = readKeys(input.home)
	if (isAppError(existing)) return existing
	if (existing === null) {
		if (syncEnabled(input.db)) return fail("sync_keys_missing")
		return newKeys(input, origin, input.token)
	}
	const unlocked = await unlockWithPassword(
		existing.bundle,
		input.password,
		existing.accountId,
		existing.bundle.version,
	)
	return isAppError(unlocked) ? unlocked : existing
}

/** Puts the bundle, then creates the space: the generation the relay reports, or the failure that stops `init`. */
async function putAndCreate(session: Session): Promise<string | null | AppError> {
	const bundle = await putBundle(session)
	if (bundle !== undefined) return bundle
	return createSpace(session)
}

/** What `init` returns: the ids, the push and the seed, and the recovery key until it is forgotten. */
function resultOf(
	input: InitInput,
	keys: KeysFile,
	pushed: PushSummary,
	seeded: boolean,
): InitResult {
	return {
		accountId: keys.accountId,
		spaceId: keys.spaceId,
		deviceId: keys.deviceId,
		pushed,
		seeded,
		recoveryKey: keys.pendingRecoveryKey,
		forgetRecoveryKey: () => writeKeys(input.home, { ...keys, pendingRecoveryKey: null }),
	}
}
