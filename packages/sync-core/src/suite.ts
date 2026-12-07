import { xchacha20poly1305 } from "@noble/ciphers/chacha.js"
import { hkdf as hkdfRaw } from "@noble/hashes/hkdf.js"
import { hmac as hmacRaw } from "@noble/hashes/hmac.js"
import { sha256 as sha256Raw } from "@noble/hashes/sha2.js"
import { concat, drawBytes, expectLength, type Random } from "./bytes"
import { SyncError } from "./errors"

/** The only suite this code writes. Every ciphertext and wrap starts with this byte (ADR 0003, decision 2). */
export const SUITE_1 = 0x01

/** XChaCha20-Poly1305 nonce length. */
export const NONCE_BYTES = 24
/** Poly1305 tag length, appended to every AEAD output. */
export const TAG_BYTES = 16
/** X25519 public and private key length, and the HPKE `enc` length for DHKEM(X25519). */
export const X25519_BYTES = 32
/** Ed25519 seed, public key and signature lengths. */
export const ED25519_SEED_BYTES = 32
export const ED25519_PUBLIC_BYTES = 32
export const ED25519_SIGNATURE_BYTES = 64

/**
 * Encrypts `plaintext` under a 32-byte key. The output is `suite ‖ nonce ‖ ciphertext-and-tag`.
 * The nonce is drawn from `random`, so a caller that passes a fixed source gets fixed output.
 */
export function seal(input: {
	readonly key: Uint8Array
	readonly plaintext: Uint8Array
	readonly aad: Uint8Array
	readonly random: Random
}): Uint8Array {
	expectLength("key", input.key, 32)
	const nonce = drawBytes(input.random, NONCE_BYTES)
	const ciphertext = xchacha20poly1305(input.key, nonce, input.aad).encrypt(input.plaintext)
	return concat(Uint8Array.of(SUITE_1), nonce, ciphertext)
}

/**
 * Decrypts a value made by `seal`. Throws `unsupported-suite` for a suite byte this code does not
 * know, and `authentication-failed` for a wrong key, a wrong AAD, or any tampering.
 */
export function open(input: {
	readonly key: Uint8Array
	readonly sealed: Uint8Array
	readonly aad: Uint8Array
}): Uint8Array {
	expectLength("key", input.key, 32)
	checkFraming(input.sealed, NONCE_BYTES + TAG_BYTES)
	const nonce = input.sealed.subarray(1, 1 + NONCE_BYTES)
	const ciphertext = input.sealed.subarray(1 + NONCE_BYTES)
	try {
		return xchacha20poly1305(input.key, nonce, input.aad).decrypt(ciphertext)
	} catch {
		throw new SyncError("authentication-failed", "ciphertext did not authenticate")
	}
}

/** SHA-256 of a byte string. */
export function sha256(data: Uint8Array): Uint8Array {
	return sha256Raw(data)
}

/** HMAC-SHA256. */
export function hmac(key: Uint8Array, data: Uint8Array): Uint8Array {
	return hmacRaw(sha256Raw, key, data)
}

/**
 * HKDF-SHA256 (RFC 5869). An empty `salt` is the same as no salt, which is how the ADR's
 * labelled derivations use it.
 */
export function hkdf(input: {
	readonly ikm: Uint8Array
	readonly salt: Uint8Array
	readonly info: Uint8Array
	readonly length: number
}): Uint8Array {
	return hkdfRaw(sha256Raw, input.ikm, input.salt, input.info, input.length)
}

/** Throws unless a sealed value carries the suite byte and at least its minimum body. */
export function checkFraming(sealed: Uint8Array, minimumBodyLength: number): void {
	if (sealed.length < 1 + minimumBodyLength) {
		throw new SyncError("ciphertext-too-short", "sealed value is shorter than its framing")
	}
	if (sealed[0] !== SUITE_1) {
		throw new SyncError("unsupported-suite", `unknown suite byte ${String(sealed[0])}`)
	}
}
