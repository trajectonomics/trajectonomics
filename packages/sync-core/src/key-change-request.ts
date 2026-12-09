import { concat, expectLength, fromHex, lengthPrefixed, utf8 } from "./bytes"
import { ed25519PublicKey, sign, verify } from "./ed25519"
import { hexOfLength } from "./log-entry"
import { LABELS } from "./labels"
import { SyncError } from "./errors"

/** A member's new public identity keys, as raw bytes: X25519 then Ed25519 (ADR 0012, decision 5). */
export type NewPublicKeys = { readonly x25519: Uint8Array; readonly ed25519: Uint8Array }

/**
 * The bytes a non-owned space key-change request signs (ADR 0012, decision 5): the key-change-request
 * label, the 16-byte space id, the account id (u16be length-prefixed), then the member's new X25519
 * and Ed25519 public keys. No bundle wraps or encrypted identity are ever sent to other members.
 */
export function keyChangeRequestMessage(input: {
	readonly spaceId: string
	readonly accountId: string
	readonly publicKeys: NewPublicKeys
}): Uint8Array {
	if (hexOfLength(input.spaceId, 16) === undefined) {
		throw new SyncError("invalid-input", "a space id is 32 lowercase hex characters")
	}
	expectLength("X25519 public key", input.publicKeys.x25519, 32)
	expectLength("Ed25519 public key", input.publicKeys.ed25519, 32)
	return concat(
		utf8(LABELS.keyChangeRequest),
		fromHex(input.spaceId),
		lengthPrefixed(input.accountId),
		input.publicKeys.x25519,
		input.publicKeys.ed25519,
	)
}

/** Signs a key-change request with the member's new Ed25519 seed (ADR 0012, decision 5). */
export function signKeyChangeRequest(input: {
	readonly ed25519Seed: Uint8Array
	readonly spaceId: string
	readonly accountId: string
	readonly publicKeys: NewPublicKeys
}): Uint8Array {
	const expected = ed25519PublicKey(input.ed25519Seed)
	if (!equalKeys(expected, input.publicKeys.ed25519)) {
		throw new SyncError("invalid-input", "the request's Ed25519 key must be the seed's public key")
	}
	return sign({ seed: input.ed25519Seed, message: keyChangeRequestMessage(input) })
}

/**
 * True only when the strict Ed25519 signature verifies under `publicKeys.ed25519` over the request
 * bytes. A malformed input is one more rejection, so it returns `false` rather than throwing.
 */
export function verifyKeyChangeRequest(input: {
	readonly spaceId: string
	readonly accountId: string
	readonly publicKeys: NewPublicKeys
	readonly signature: Uint8Array
}): boolean {
	let message: Uint8Array
	try {
		message = keyChangeRequestMessage(input)
	} catch (error) {
		if (error instanceof SyncError) return false
		throw error
	}
	return verify({ publicKey: input.publicKeys.ed25519, message, signature: input.signature })
}

function equalKeys(a: Uint8Array, b: Uint8Array): boolean {
	return a.length === b.length && a.every((byte, index) => byte === b[index])
}
