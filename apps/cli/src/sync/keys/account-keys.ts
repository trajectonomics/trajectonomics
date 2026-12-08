import {
	drawBytes,
	encodeRecoveryKey,
	type Identity,
	makeAccountRootKey,
	makeIdentity,
	type Random,
	type SignedKeyBundle,
	SUITE_1_ARGON2,
	sealIdentity,
	signKeyBundle,
	toHex,
	wrapArkWithPassword,
	wrapArkWithRecoveryKey,
} from "@trajectonomics/sync-core"
import { type AppError, fail } from "../../errors"
import { checkPassword } from "./password"
import { checkNewBundle } from "./self-check"
import { FIRST_VERSION } from "./wraps"

/** The recovery key is 32 random bytes, written as 56 characters (ADR 0003, decision 6). */
const RECOVERY_KEY_BYTES = 32

/** What a new account starts with: its root key, its identity keys, its signed bundle and its recovery key text. */
export type AccountKeys = {
	readonly ark: Uint8Array
	readonly identity: Identity
	readonly bundle: SignedKeyBundle
	/** The recovery key as the person writes it down: 14 groups of four Crockford characters. */
	readonly recoveryKey: string
}

/** The public halves of an identity, as a bundle and a membership entry name them. */
export function publicKeysOf(identity: Identity): { x25519: string; ed25519: string } {
	return { x25519: toHex(identity.x25519Public), ed25519: toHex(identity.ed25519Public) }
}

/**
 * Makes a new account's keys: the root key, the identity keys, a password wrap and a recovery wrap, and the
 * signed version-1 bundle. Before it returns, it opens each wrap and the sealed identity from the bundle it
 * made (root ADR 0008, decision 6), so a key that will not open is never sent. The password must pass
 * `checkPassword` (root ADR 0003, decision 7).
 */
export async function createAccountKeys(input: {
	readonly password: string
	readonly accountId: string
	readonly random: Random
}): Promise<AccountKeys | AppError> {
	const check = checkPassword(input.password)
	if (!check.ok) return fail("sync_password_weak", { message: check.reason })
	const { password, accountId, random } = input
	const ark = makeAccountRootKey(random)
	const identity = makeIdentity(random)
	const recoveryKey = drawBytes(random, RECOVERY_KEY_BYTES)
	const passwordWrap = await wrapArkWithPassword({
		ark,
		password,
		accountId,
		params: SUITE_1_ARGON2,
		random,
	})
	const recoveryWrap = wrapArkWithRecoveryKey({ ark, recoveryKey, random })
	const bundle = signKeyBundle({
		bundle: {
			version: FIRST_VERSION,
			suite: 1,
			accountId,
			publicKeys: publicKeysOf(identity),
			encryptedIdentity: sealIdentity({ ark, identity, random }),
			wraps: [passwordWrap, recoveryWrap],
		},
		ed25519Seed: identity.ed25519Seed,
	})
	const recoveryText = encodeRecoveryKey(recoveryKey)
	const checked = await checkNewBundle({
		bundle,
		ark,
		identity,
		password,
		accountId,
		recoveryKey,
		recoveryText,
	})
	if (checked !== undefined) return checked
	return { ark, identity, bundle, recoveryKey: recoveryText }
}
