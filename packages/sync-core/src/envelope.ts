import { concat, equalBytes, expectLength, lengthPrefixed, type Random, u32be, utf8 } from "./bytes"
import { SyncError } from "./errors"
import { hpkeOpen, hpkeSeal } from "./hpke"
import { LABELS } from "./labels"
import { SPACE_ID_BYTES } from "./record"
import { sha256 } from "./suite"

const KEY_BYTES = 32

/** The HPKE `info` of an envelope: envelope label ‖ space id ‖ epoch (u32 big-endian) ‖ u16-prefixed recipient id. */
export function envelopeInfo(input: {
	readonly spaceId: Uint8Array
	readonly epoch: number
	readonly recipientId: string
}): Uint8Array {
	expectLength("space id", input.spaceId, SPACE_ID_BYTES)
	return concat(
		utf8(LABELS.envelope),
		input.spaceId,
		u32be(input.epoch),
		lengthPrefixed(input.recipientId),
	)
}

/**
 * An epoch's key commitment: SHA-256(key commit label ‖ space id ‖ epoch ‖ space key ‖ index key).
 * A membership entry signs it, and a recipient checks the unwrapped keys against it (ADR 0004).
 */
export function keyCommit(input: {
	readonly spaceId: Uint8Array
	readonly epoch: number
	readonly spaceKey: Uint8Array
	readonly indexKey: Uint8Array
}): Uint8Array {
	expectLength("space id", input.spaceId, SPACE_ID_BYTES)
	expectLength("space key", input.spaceKey, KEY_BYTES)
	expectLength("index key", input.indexKey, KEY_BYTES)
	return sha256(
		concat(
			utf8(LABELS.keyCommit),
			input.spaceId,
			u32be(input.epoch),
			input.spaceKey,
			input.indexKey,
		),
	)
}

/**
 * Seals an epoch's space key and index key to a member's X25519 public key. The plaintext is the
 * space key followed by the index key, and the result is `suite ‖ enc ‖ ciphertext`.
 */
export async function sealEnvelope(input: {
	readonly recipientPublicKey: Uint8Array
	readonly recipientId: string
	readonly spaceId: Uint8Array
	readonly epoch: number
	readonly spaceKey: Uint8Array
	readonly indexKey: Uint8Array
	readonly random: Random
}): Promise<Uint8Array> {
	expectLength("space key", input.spaceKey, KEY_BYTES)
	expectLength("index key", input.indexKey, KEY_BYTES)
	return hpkeSeal({
		recipientPublicKey: input.recipientPublicKey,
		info: envelopeInfo(input),
		plaintext: concat(input.spaceKey, input.indexKey),
		random: input.random,
	})
}

/**
 * Opens an envelope and checks the keys against the commitment the membership log signed for the
 * epoch. A key that doesn't match throws `commitment-mismatch`, so a relay that substituted
 * another epoch's keys is caught here.
 */
export async function openEnvelope(input: {
	readonly recipientPrivateKey: Uint8Array
	readonly recipientId: string
	readonly spaceId: Uint8Array
	readonly epoch: number
	readonly envelope: Uint8Array
	readonly expectedCommit: Uint8Array
}): Promise<{ readonly spaceKey: Uint8Array; readonly indexKey: Uint8Array }> {
	const plaintext = expectLength(
		"envelope plaintext",
		await hpkeOpen({
			recipientPrivateKey: input.recipientPrivateKey,
			info: envelopeInfo(input),
			sealed: input.envelope,
		}),
		KEY_BYTES * 2,
	)
	const spaceKey = plaintext.slice(0, KEY_BYTES)
	const indexKey = plaintext.slice(KEY_BYTES)
	const commitment = keyCommit({ spaceId: input.spaceId, epoch: input.epoch, spaceKey, indexKey })
	if (!equalBytes(commitment, input.expectedCommit)) {
		throw new SyncError(
			"commitment-mismatch",
			"the envelope's keys do not match the epoch's commitment",
		)
	}
	return { spaceKey, indexKey }
}
