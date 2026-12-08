import {
	decodeRecoveryKey,
	type Identity,
	openIdentity,
	type SignedKeyBundle,
	SyncError,
	toHex,
	verifyKeyBundle,
	type Wrap,
} from "@trajectonomics/sync-core"
import type { AppError } from "../../errors"
import { keysCorrupt } from "./key-errors"

/** The version of a new account's first bundle (ADR 0003, decision 5). */
export const FIRST_VERSION = 1

/** The keys a bundle opens to: the account root key and the identity keys inside it. */
export type UnlockedKeys = { readonly ark: Uint8Array; readonly identity: Identity }

/** The wrap of one kind in a bundle, or undefined when the bundle holds none. */
export function wrapOf<K extends Wrap["kind"]>(
	bundle: SignedKeyBundle,
	kind: K,
): Extract<Wrap, { kind: K }> | undefined {
	return bundle.wraps.find((wrap): wrap is Extract<Wrap, { kind: K }> => wrap.kind === kind)
}

/** The bytes of a recovery key text, or undefined when the text is not one (sync-core's check decides). */
export function typedRecoveryKey(text: string): Uint8Array | undefined {
	try {
		return decodeRecoveryKey(text)
	} catch (error) {
		if (error instanceof SyncError) return undefined
		throw error
	}
}

/**
 * A wrap that does not open is the wrong key the caller tried. A wrap that cannot be read at all (an
 * unknown suite, a truncated value) is a corrupt bundle. Anything else is a bug, and it throws.
 */
export function openFailure(error: unknown, wrongKey: () => AppError): AppError {
	if (error instanceof SyncError && error.code === "authentication-failed") return wrongKey()
	if (error instanceof SyncError) return keysCorrupt("a wrap in it cannot be read")
	throw error
}

/**
 * Opens the identity inside an unlocked wrap, then verifies the bundle under the key it holds (openretire
 * ADR-0095 §2, "Trust on join"). The bundle's X25519 key must also be the one the identity holds.
 */
export function openAndTrust(
	bundle: SignedKeyBundle,
	ark: Uint8Array,
	accountId: string,
	lastSeenVersion: number,
): UnlockedKeys | AppError {
	let identity: Identity
	try {
		identity = openIdentity({ ark, encryptedIdentity: bundle.encryptedIdentity })
	} catch (error) {
		if (error instanceof SyncError) return keysCorrupt("its identity keys do not open")
		throw error
	}
	if (bundle.publicKeys.x25519 !== toHex(identity.x25519Public)) {
		return keysCorrupt("its public encryption key is not the one its identity holds")
	}
	return bundleVerifies(bundle, identity, accountId, lastSeenVersion)
		? { ark, identity }
		: keysCorrupt(
				"it does not verify under the identity key it holds, or it is older than the newest version seen",
			)
}

/** True only when the bundle is signed by this identity, for this account, and is not older than `lastSeenVersion`. */
export function bundleVerifies(
	bundle: SignedKeyBundle,
	identity: Identity,
	accountId: string,
	lastSeenVersion: number,
): boolean {
	return verifyKeyBundle(bundle, {
		trustedSigningKey: identity.ed25519Public,
		accountId,
		lastSeenVersion,
	})
}
