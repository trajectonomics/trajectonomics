import { Chacha20Poly1305 } from "@hpke/chacha20poly1305"
import { CipherSuite, DhkemX25519HkdfSha256, HkdfSha256 } from "@hpke/core"
import { x25519 } from "@noble/curves/ed25519.js"
import { concat, drawBytes, expectLength, type Random } from "./bytes"
import { SyncError } from "./errors"
import { checkFraming, SUITE_1, TAG_BYTES, X25519_BYTES } from "./suite"

const kem = new DhkemX25519HkdfSha256()
const suite = new CipherSuite({
	kem,
	kdf: new HkdfSha256(),
	aead: new Chacha20Poly1305(),
})

/** A fixed probe scalar. X25519 clamps it to a multiple of 8, so the product is zero only for a low-order point. */
const PROBE_SCALAR = new Uint8Array(32).fill(9)

/**
 * HPKE base mode (RFC 9180) to a recipient's X25519 public key, with `info` bound in. The output
 * is `suite ‖ enc ‖ ciphertext-and-tag`.
 *
 * The ephemeral key pair is derived from 32 bytes drawn from `random`, and passed to
 * `@hpke/common` as `ekm`, which feeds `DeriveKeyPair` (RFC 9180 §7.1.3). Its own comment marks
 * `ekm` for testing, but the value here is fresh per call, and this keeps the core free of any
 * entropy source (ADR 0003, decisions 3 and 10).
 */
export async function hpkeSeal(input: {
	readonly recipientPublicKey: Uint8Array
	readonly info: Uint8Array
	readonly plaintext: Uint8Array
	readonly random: Random
}): Promise<Uint8Array> {
	expectLength("recipient public key", input.recipientPublicKey, X25519_BYTES)
	if (isLowOrder(input.recipientPublicKey)) {
		throw new SyncError("invalid-input", "recipient public key is a low-order point")
	}
	const ephemeralSeed = drawBytes(input.random, 32)
	const recipientPublicKey = await kem.deserializePublicKey(input.recipientPublicKey)
	const sealed = await suite.seal(
		{ recipientPublicKey, info: input.info, ekm: ephemeralSeed },
		input.plaintext,
	)
	return concat(Uint8Array.of(SUITE_1), new Uint8Array(sealed.enc), new Uint8Array(sealed.ct))
}

/** Opens a value made by `hpkeSeal` with the recipient's X25519 private key and the same `info`. */
export async function hpkeOpen(input: {
	readonly recipientPrivateKey: Uint8Array
	readonly info: Uint8Array
	readonly sealed: Uint8Array
}): Promise<Uint8Array> {
	expectLength("recipient private key", input.recipientPrivateKey, X25519_BYTES)
	checkFraming(input.sealed, X25519_BYTES + TAG_BYTES)
	const enc = input.sealed.subarray(1, 1 + X25519_BYTES)
	const ciphertext = input.sealed.subarray(1 + X25519_BYTES)
	const recipientKey = await kem.deserializePrivateKey(input.recipientPrivateKey)
	try {
		const plaintext = await suite.open({ recipientKey, enc, info: input.info }, ciphertext)
		return new Uint8Array(plaintext)
	} catch {
		throw new SyncError("authentication-failed", "HPKE value did not open")
	}
}

/** True only when the X25519 shared secret with a probe scalar is all zero, which needs a low-order point. */
function isLowOrder(publicKey: Uint8Array): boolean {
	try {
		x25519.getSharedSecret(PROBE_SCALAR, publicKey)
		return false
	} catch {
		return true
	}
}
