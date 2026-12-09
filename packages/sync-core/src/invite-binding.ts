import {
	concat,
	drawBytes,
	expectLength,
	fromHex,
	lengthPrefixed,
	type Random,
	utf8,
} from "./bytes"
import { LABELS } from "./labels"
import type { PublicKeys } from "./log-state"
import { hkdf, hmac, SUITE_1, sha256 } from "./suite"
import { INVITE_LIMITS } from "./wire-invite-fields"

/** The invite secret's length: 32 random bytes, kept out of the relay (ADR 0010, decision 1). */
export const INVITE_SECRET_BYTES = 32
/** The invite id's length: the first 16 bytes of SHA-256 over the invite id label and the secret. */
export const INVITE_ID_BYTES = 16
/** The most bytes a sealed card may take (ADR 0010, decision 3). */
export const CARD_MAX_BYTES: number = INVITE_LIMITS.cardBytes

const KEY_BYTES = 32
const NO_SALT = new Uint8Array(0)

/** A fresh invite secret, drawn from the caller's randomness (ADR 0010, decision 1). */
export function makeInviteSecret(random: Random): Uint8Array {
	return drawBytes(random, INVITE_SECRET_BYTES)
}

/** The invite id a secret registers: SHA-256 over the invite id label and the secret, first 16 bytes (ADR 0010, decision 1). */
export function inviteIdOf(secret: Uint8Array): Uint8Array {
	expectLength("invite secret", secret, INVITE_SECRET_BYTES)
	return sha256(concat(utf8(LABELS.inviteId), secret)).slice(0, INVITE_ID_BYTES)
}

/**
 * The bytes a join request's MAC and card are bound to (ADR 0010, decision 3): the space id, the
 * invite id, the account id (u16-prefixed), then the X25519 and Ed25519 public keys.
 */
export function joinBinding(input: {
	readonly spaceId: string
	readonly inviteId: Uint8Array
	readonly accountId: string
	readonly publicKeys: PublicKeys
}): Uint8Array {
	return concat(
		expectLength("space id", fromHex(input.spaceId), 16),
		expectLength("invite id", input.inviteId, INVITE_ID_BYTES),
		lengthPrefixed(input.accountId),
		expectLength("X25519 public key", fromHex(input.publicKeys.x25519), KEY_BYTES),
		expectLength("Ed25519 public key", fromHex(input.publicKeys.ed25519), KEY_BYTES),
	)
}

/** The MAC of a join request's binding, keyed by the secret through HKDF over the invite mac label (ADR 0010, decision 3). */
export function macOf(secret: Uint8Array, binding: Uint8Array): Uint8Array {
	const key = hkdf({ ikm: secret, salt: NO_SALT, info: utf8(LABELS.inviteMac), length: KEY_BYTES })
	return hmac(key, binding)
}

/** The card key of a secret: HKDF over the invite card label (ADR 0010, decision 3). */
export function cardKeyOf(secret: Uint8Array): Uint8Array {
	return hkdf({ ikm: secret, salt: NO_SALT, info: utf8(LABELS.inviteCard), length: KEY_BYTES })
}

/** The card's AAD: the suite byte, the card label, then the binding, so a card is tied to its request. */
export function cardAad(binding: Uint8Array): Uint8Array {
	return concat(Uint8Array.of(SUITE_1), utf8(LABELS.inviteCard), binding)
}
