import { ed25519, x25519 } from "@noble/curves/ed25519.js"
import { sha512 } from "@noble/hashes/sha2.js"
import { concat, equalBytes, expectLength } from "./bytes"
import {
	ED25519_PUBLIC_BYTES,
	ED25519_SEED_BYTES,
	ED25519_SIGNATURE_BYTES,
	X25519_BYTES,
} from "./suite"

/** Ed25519's prime-order subgroup order L = 2^252 + 27742317777372353535851937790883648493. */
const ED25519_ORDER = 2n ** 252n + 27742317777372353535851937790883648493n

const Point = ed25519.Point

/** Ed25519 signature by the identity signing key, given its 32-byte seed. Ed25519 is deterministic. */
export function sign(input: {
	readonly seed: Uint8Array
	readonly message: Uint8Array
}): Uint8Array {
	expectLength("Ed25519 seed", input.seed, ED25519_SEED_BYTES)
	return ed25519.sign(input.message, input.seed)
}

/**
 * Strict Ed25519 verification, at least as strict as `ed25519-dalek`'s `verify_strict` (RFC 8032
 * §5.1.7, ADR 0003 decision 3). It also refuses a non-canonical public key, which dalek may accept,
 * so the Rust client checks that explicitly. It rejects a non-canonical S, a small-order or non-canonical public key or R, and a
 * signature whose R is not the cofactorless `[S]B − [k]A`. That last check refuses a mixed-order
 * R, which the cofactored equation that noble checks would accept. It returns `false` rather than
 * throwing, so a relay's bad input is one more rejected signature.
 */
export function verify(input: {
	readonly publicKey: Uint8Array
	readonly message: Uint8Array
	readonly signature: Uint8Array
}): boolean {
	if (input.publicKey.length !== ED25519_PUBLIC_BYTES) return false
	if (input.signature.length !== ED25519_SIGNATURE_BYTES) return false
	const r = input.signature.subarray(0, 32)
	const s = littleEndianToBigInt(input.signature.subarray(32))
	if (s >= ED25519_ORDER) return false
	const a = decodePoint(input.publicKey)
	const rPoint = decodePoint(r)
	if (a === undefined || rPoint === undefined) return false
	if (a.isSmallOrder() || rPoint.isSmallOrder()) return false
	if (!ed25519.verify(input.signature, input.message, input.publicKey, { zip215: false })) {
		return false
	}
	const k = littleEndianToBigInt(sha512(concat(r, input.publicKey, input.message))) % ED25519_ORDER
	return equalBytes(Point.BASE.multiplyUnsafe(s).subtract(a.multiplyUnsafe(k)).toBytes(), r)
}

/** The Ed25519 public key of a 32-byte seed. */
export function ed25519PublicKey(seed: Uint8Array): Uint8Array {
	expectLength("Ed25519 seed", seed, ED25519_SEED_BYTES)
	return ed25519.getPublicKey(seed)
}

/** The X25519 public key of a 32-byte private key. */
export function x25519PublicKey(privateKey: Uint8Array): Uint8Array {
	expectLength("X25519 private key", privateKey, X25519_BYTES)
	return x25519.getPublicKey(privateKey)
}

/** The point an encoding names, or `undefined` for a non-canonical or off-curve encoding. */
function decodePoint(encoding: Uint8Array): ReturnType<typeof Point.fromBytes> | undefined {
	try {
		return Point.fromBytes(encoding, false)
	} catch {
		return undefined
	}
}

function littleEndianToBigInt(bytes: Uint8Array): bigint {
	let value = 0n
	for (let i = bytes.length - 1; i >= 0; i--) value = (value << 8n) | BigInt(bytes[i] ?? 0)
	return value
}
