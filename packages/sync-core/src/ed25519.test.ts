import { describe, expect, test } from "bun:test"
import { ed25519 } from "@noble/curves/ed25519.js"
import {
	concat,
	ed25519PublicKey,
	fromHex,
	SyncError,
	sign,
	toHex,
	utf8,
	verify,
	x25519PublicKey,
} from "./index"

const message = utf8("message")

// RFC 8032 section 7.1, test 1 (empty message).
const rfcSeed = fromHex("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60")
const rfcPublic = fromHex("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a")
const rfcSignature = fromHex(
	"e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b",
)

// The Ed25519 identity point, encoded: y = 1, x = 0. Its order is 1, so it is small order.
const identityPoint = Uint8Array.from([1, ...new Uint8Array(31)])

// L, the order of the prime subgroup, little-endian, and S + L for a signature with S = rfc S.
const ORDER_LE = fromHex("edd3f55c1a631258d69cf7a2def9de1400000000000000000000000000000010")

function addLittleEndian(a: Uint8Array, b: Uint8Array): Uint8Array {
	const out = new Uint8Array(33)
	let carry = 0
	for (let i = 0; i < 33; i++) {
		const sum = (a[i] ?? 0) + (b[i] ?? 0) + carry
		out[i] = sum & 0xff
		carry = sum >> 8
	}
	return out
}

describe("Ed25519 sign and strict verify", () => {
	test("reproduces RFC 8032 test 1 and verifies it", () => {
		expect(toHex(ed25519PublicKey(rfcSeed))).toBe(toHex(rfcPublic))
		expect(toHex(sign({ seed: rfcSeed, message: new Uint8Array(0) }))).toBe(toHex(rfcSignature))
		expect(
			verify({ publicKey: rfcPublic, message: new Uint8Array(0), signature: rfcSignature }),
		).toBe(true)
	})

	test("rejects a signature over a different message", () => {
		const signature = sign({ seed: rfcSeed, message })
		expect(verify({ publicKey: ed25519PublicKey(rfcSeed), message, signature })).toBe(true)
		expect(
			verify({ publicKey: ed25519PublicKey(rfcSeed), message: utf8("other"), signature }),
		).toBe(false)
	})

	test("rejects a wrong-length public key or signature without throwing", () => {
		expect(verify({ publicKey: new Uint8Array(31), message, signature: rfcSignature })).toBe(false)
		expect(verify({ publicKey: rfcPublic, message, signature: new Uint8Array(63) })).toBe(false)
	})

	test("rejects a non-canonical S (S + L), which ZIP-215 would also reject", () => {
		const s = rfcSignature.slice(32)
		const bumped = addLittleEndian(s, ORDER_LE).slice(0, 32)
		const forged = concat(rfcSignature.slice(0, 32), bumped)
		expect(verify({ publicKey: rfcPublic, message: new Uint8Array(0), signature: forged })).toBe(
			false,
		)
	})

	test("rejects a small-order public key and a small-order R, which ZIP-215 accepts", () => {
		// Published case: A and R are both the identity point and S = 0. Cofactored (ZIP-215)
		// verification accepts it for any message, and strict verification must not.
		const zeroS = new Uint8Array(32)
		const forged = concat(identityPoint, zeroS)
		expect(verify({ publicKey: identityPoint, message, signature: forged })).toBe(false)
		expect(
			verify({
				publicKey: rfcPublic,
				message,
				signature: concat(identityPoint, rfcSignature.slice(32)),
			}),
		).toBe(false)
	})

	test("rejects a non-canonical public key encoding", () => {
		expect(
			verify({ publicKey: new Uint8Array(32).fill(0xff), message, signature: rfcSignature }),
		).toBe(false)
	})

	test("rejects a mixed-order R that the cofactored check accepts, as ed25519-dalek's verify_strict does", () => {
		// Chalkias, Garillot, Kondi and Nikolaenko, "Taming the many EdDSAs" (2020). R = [r]B + T with
		// T of order 8, built by scripts/vectors/ed25519-mixed.ts. noble's cofactored equation holds,
		// and [S]B − [k]A = [r]B, which is not R, so the cofactorless equation fails.
		const publicKey = fromHex("858353489581d17b7d319674cb0bb7232c881a6d94047349d5becf3c5b77987b")
		const mixedMessage = fromHex("6d69786564206f726465722052")
		const signature = fromHex(
			"2bdb41cf90cc9178595f147d20a5982828628ac0255f1e159d961156f7a6ac9aec4f102687b4ca8edbc43561c36c6bb6fa7280e4fefa1a3266507098ae64f40e",
		)
		expect(ed25519.verify(signature, mixedMessage, publicKey, { zip215: false })).toBe(true)
		expect(verify({ publicKey, message: mixedMessage, signature })).toBe(false)
	})
})

describe("key derivation from seeds", () => {
	test("X25519 public key of RFC 7748 Alice (section 6.1)", () => {
		const alicePrivate = fromHex("77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a")
		expect(toHex(x25519PublicKey(alicePrivate))).toBe(
			"8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a",
		)
	})

	test("refuses seeds and private keys of the wrong length", () => {
		expect(() => ed25519PublicKey(new Uint8Array(31))).toThrow(SyncError)
		expect(() => x25519PublicKey(new Uint8Array(31))).toThrow(SyncError)
		expect(() => sign({ seed: new Uint8Array(31), message })).toThrow(SyncError)
	})
})
