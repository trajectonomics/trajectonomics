import { concat, expectLength, lengthPrefixed, utf8 } from "./bytes"
import { SyncError } from "./errors"
import { ed25519PublicKey, sign, verify } from "./ed25519"
import { LABELS } from "./labels"
import { ED25519_SEED_BYTES, hkdf } from "./suite"

/** The Ed25519 sign-in key of a printed emergency kit (ADR 0012, decision 3). */
export type KitAuthKey = { readonly seed: Uint8Array; readonly publicKey: Uint8Array }

/** The challenge nonce is 32 random bytes (ADR 0012, decision 4). */
const NONCE_BYTES = 32

/**
 * The kit sign-in key of a kit key: the seed is HKDF-SHA256 of the kit key with an empty salt and the
 * kit-auth label, and the public key is its Ed25519 public key (ADR 0003, decision 3; ADR 0012, decision 3).
 */
export function deriveKitAuthKey(kitKey: Uint8Array): KitAuthKey {
	expectLength("kit key", kitKey, 32)
	const seed = hkdf({
		ikm: kitKey,
		salt: new Uint8Array(0),
		info: utf8(LABELS.kitAuth),
		length: ED25519_SEED_BYTES,
	})
	return { seed, publicKey: ed25519PublicKey(seed) }
}

/**
 * The bytes a kit challenge signs (ADR 0012, decision 4): the kit-auth label, then the owner, kit id,
 * holder and challenge id, each u16be length-prefixed, then the 32-byte nonce.
 */
export function kitChallengeMessage(input: {
	readonly owner: string
	readonly kitId: string
	readonly holder: string
	readonly challengeId: string
	readonly nonce: Uint8Array
}): Uint8Array {
	expectLength("challenge nonce", input.nonce, NONCE_BYTES)
	return concat(
		utf8(LABELS.kitAuth),
		lengthPrefixed(input.owner),
		lengthPrefixed(input.kitId),
		lengthPrefixed(input.holder),
		lengthPrefixed(input.challengeId),
		input.nonce,
	)
}

/** The 64-byte signature of a kit challenge, made from the kit key (ADR 0012, decision 4). */
export function signKitChallenge(input: {
	readonly kitKey: Uint8Array
	readonly owner: string
	readonly kitId: string
	readonly holder: string
	readonly challengeId: string
	readonly nonce: Uint8Array
}): Uint8Array {
	const { seed } = deriveKitAuthKey(input.kitKey)
	return sign({ seed, message: kitChallengeMessage(input) })
}

/**
 * True only when the strict Ed25519 signature verifies under the kit's sign-in public key over the
 * challenge bytes. A malformed field is one more rejection, so this returns `false` rather than throwing.
 */
export function verifyKitChallenge(input: {
	readonly publicKey: Uint8Array
	readonly owner: string
	readonly kitId: string
	readonly holder: string
	readonly challengeId: string
	readonly nonce: Uint8Array
	readonly signature: Uint8Array
}): boolean {
	let message: Uint8Array
	try {
		message = kitChallengeMessage(input)
	} catch (error) {
		if (error instanceof SyncError) return false
		throw error
	}
	return verify({ publicKey: input.publicKey, message, signature: input.signature })
}
