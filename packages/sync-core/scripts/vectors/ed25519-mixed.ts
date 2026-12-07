import { ed25519 } from "@noble/curves/ed25519.js"
import { sha512 } from "@noble/hashes/sha2.js"
import { concat, toHex, utf8 } from "../../src/index"
import { fixed } from "./helpers"

const Point = ed25519.Point
const ORDER = 2n ** 252n + 27742317777372353535851937790883648493n

function littleEndian(bytes: Uint8Array): bigint {
	let value = 0n
	for (let i = bytes.length - 1; i >= 0; i--) value = (value << 8n) | BigInt(bytes[i] ?? 0)
	return value
}

function fromLittleEndian(value: bigint): Uint8Array {
	const out = new Uint8Array(32)
	let rest = value
	for (let i = 0; i < 32; i++) {
		out[i] = Number(rest & 0xffn)
		rest >>= 8n
	}
	return out
}

/** The first point of order 8, scanning y = 2, 3, ...: L times a point outside the prime-order subgroup. */
function torsionPoint(): ReturnType<typeof Point.BASE.add> {
	for (let y = 2n; ; y++) {
		let point: ReturnType<typeof Point.fromBytes>
		try {
			point = Point.fromBytes(fromLittleEndian(y), false)
		} catch {
			continue
		}
		const torsion = point.multiplyUnsafe(ORDER - 1n).add(point)
		if (!torsion.is0() && torsion.isSmallOrder() && !torsion.multiplyUnsafe(4n).is0()) {
			return torsion
		}
	}
}

/**
 * A signature whose R has a torsion part: R = [r]B + T with T of order 8, and S = r + k·a for
 * k = SHA-512(R ‖ A ‖ M). The cofactored equation holds, so a cofactored verifier accepts it. The
 * cofactorless equation does not, since [S]B − [k]A = [r]B, which is not R. The identity seed is
 * fixed, so the output is too.
 */
export function mixedOrderSignature(): { publicKey: string; message: string; signature: string } {
	const seed = fixed("mixed-order identity seed", 32)
	const hash = sha512(seed)
	const scalar = littleEndian(hash.slice(0, 32))
	const a = (scalar & ((1n << 254n) - 8n)) | (1n << 254n)
	const publicKey = Point.BASE.multiplyUnsafe(a % ORDER).toBytes()
	const message = utf8("mixed order R")
	const r = littleEndian(sha512(concat(hash.slice(32), message))) % ORDER
	const encodedR = Point.BASE.multiplyUnsafe(r).add(torsionPoint()).toBytes()
	const k = littleEndian(sha512(concat(encodedR, publicKey, message))) % ORDER
	const s = (r + k * (a % ORDER)) % ORDER
	return {
		publicKey: toHex(publicKey),
		message: toHex(message),
		signature: toHex(concat(encodedR, fromLittleEndian(s))),
	}
}
