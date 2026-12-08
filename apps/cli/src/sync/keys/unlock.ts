import {
	type SignedKeyBundle,
	unwrapArkWithPassword,
	unwrapArkWithRecoveryKey,
} from "@trajectonomics/sync-core"
import type { AppError } from "../../errors"
import { keysCorrupt, wrongPassword, wrongRecovery } from "./key-errors"
import { openAndTrust, openFailure, typedRecoveryKey, type UnlockedKeys, wrapOf } from "./wraps"

export type { UnlockedKeys } from "./wraps"

/**
 * Unlocks a bundle with the sync password, then verifies it. The bundle is refused when it is older than
 * `lastSeenVersion`, the newest version this device has seen (openretire ADR-0095 §2).
 */
export async function unlockWithPassword(
	bundle: SignedKeyBundle,
	password: string,
	accountId: string,
	lastSeenVersion: number,
): Promise<UnlockedKeys | AppError> {
	const wrap = wrapOf(bundle, "password")
	if (wrap === undefined) return keysCorrupt("it holds no password wrap")
	let ark: Uint8Array
	try {
		ark = await unwrapArkWithPassword({ wrap, password, accountId })
	} catch (error) {
		return openFailure(error, wrongPassword)
	}
	return openAndTrust(bundle, ark, accountId, lastSeenVersion)
}

/**
 * Unlocks a bundle with the recovery key the person wrote down, then verifies it. A text that is not a
 * recovery key (wrong length, a character outside the alphabet, a failed check) is the same refusal as a
 * key that does not open: `sync_recovery_wrong`. `accountId` is the account the caller knows, never the
 * bundle's own claim, and `lastSeenVersion` the newest version this device has seen; neither has a default.
 */
export function unlockWithRecovery(
	bundle: SignedKeyBundle,
	recoveryText: string,
	accountId: string,
	lastSeenVersion: number,
): UnlockedKeys | AppError {
	const wrap = wrapOf(bundle, "recovery")
	if (wrap === undefined) return keysCorrupt("it holds no recovery wrap")
	const recoveryKey = typedRecoveryKey(recoveryText)
	if (recoveryKey === undefined) return wrongRecovery()
	let ark: Uint8Array
	try {
		ark = unwrapArkWithRecoveryKey({ wrap, recoveryKey })
	} catch (error) {
		return openFailure(error, wrongRecovery)
	}
	return openAndTrust(bundle, ark, accountId, lastSeenVersion)
}
