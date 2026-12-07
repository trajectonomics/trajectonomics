import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import {
	type BundleExpectation,
	bundleMessage,
	concat,
	type KeyBundle,
	LABELS,
	makeIdentity,
	type SignedKeyBundle,
	safetyCode,
	sealIdentity,
	signKeyBundle,
	toHex,
	utf8,
	verifyKeyBundle,
	wrapArkWithRecoveryKey,
} from "./index"

const rnd =
	(seed: number) =>
	(n: number): Uint8Array =>
		Uint8Array.from({ length: n }, (_, i) => (i * 19 + seed) & 0xff)
const ark = rnd(1)(32)
const accountId = "01900000-0000-7000-8000-00000000abcd"
const recoveryKey = rnd(2)(32)

describe("signed key bundle", () => {
	const identity = makeIdentity(rnd(23))
	const wrap = wrapArkWithRecoveryKey({ ark, recoveryKey, random: rnd(24) })
	const body: KeyBundle = {
		version: 3,
		suite: 1,
		accountId,
		publicKeys: { x25519: toHex(identity.x25519Public), ed25519: toHex(identity.ed25519Public) },
		encryptedIdentity: sealIdentity({ ark, identity, random: rnd(25) }),
		wraps: [wrap],
	}
	const expected: BundleExpectation = {
		trustedSigningKey: identity.ed25519Public,
		accountId,
		lastSeenVersion: 3,
	}
	const signed = signKeyBundle({ bundle: body, ed25519Seed: identity.ed25519Seed })

	test("signs over the bundle label and the canonical signed fields, and verifies under the trusted key", () => {
		expect(verifyKeyBundle(signed, expected)).toBe(true)
		expect(toHex(bundleMessage(body)).startsWith(toHex(utf8(LABELS.bundle)))).toBe(true)
		expect(bundleMessage(body).length).toBeGreaterThan(utf8(LABELS.bundle).length)
	})

	test("a change to any signed field fails verification", () => {
		expect(verifyKeyBundle({ ...signed, version: 4 }, expected)).toBe(false)
		expect(verifyKeyBundle({ ...signed, accountId: "other" }, expected)).toBe(false)
		expect(verifyKeyBundle({ ...signed, wraps: [] }, expected)).toBe(false)
	})

	test("re-signing a signed bundle with a new version verifies, because the signature is not signed over", () => {
		const resigned = signKeyBundle({
			bundle: { ...signed, version: 4 },
			ed25519Seed: identity.ed25519Seed,
		})
		expect(verifyKeyBundle(resigned, { ...expected, lastSeenVersion: 4 })).toBe(true)
		expect(resigned.signature).not.toBe(signed.signature)
	})

	test("refuses a version older than the last one the device saw, and accepts an equal one", () => {
		expect(verifyKeyBundle(signed, { ...expected, lastSeenVersion: 4 })).toBe(false)
		expect(verifyKeyBundle(signed, { ...expected, lastSeenVersion: 3 })).toBe(true)
	})

	test("returns false, never throws, for a relay bundle with no public keys", () => {
		const bare = { ...signed, publicKeys: undefined } as unknown as SignedKeyBundle
		expect(verifyKeyBundle(bare, expected)).toBe(false)
	})

	test("refuses a bundle for another account or suite", () => {
		expect(verifyKeyBundle(signed, { ...expected, accountId: "other" })).toBe(false)
		expect(verifyKeyBundle({ ...signed, suite: 2 } as unknown as SignedKeyBundle, expected)).toBe(
			false,
		)
	})

	test("refuses a signature by another key, and a bundle whose key is not the trusted one", () => {
		const other = makeIdentity(rnd(26))
		const forged = signKeyBundle({ bundle: body, ed25519Seed: other.ed25519Seed })
		expect(verifyKeyBundle({ ...forged, publicKeys: body.publicKeys }, expected)).toBe(false)
		expect(verifyKeyBundle(signed, { ...expected, trustedSigningKey: other.ed25519Public })).toBe(
			false,
		)
	})

	test("the relay attack: old wraps, a raised version, swapped keys and the relay's own signature are refused", () => {
		const relay = makeIdentity(rnd(28))
		const forged = signKeyBundle({
			bundle: {
				...body,
				version: 9,
				publicKeys: { x25519: toHex(relay.x25519Public), ed25519: toHex(relay.ed25519Public) },
			},
			ed25519Seed: relay.ed25519Seed,
		})
		expect(verifyKeyBundle(forged, { ...expected, lastSeenVersion: 1 })).toBe(false)
		expect(verifyKeyBundle({ ...signed, publicKeys: forged.publicKeys }, expected)).toBe(false)
	})

	test("a malformed signature, a non-hex key, a wrong-length X25519 key or a non-integer version is refused without throwing", () => {
		expect(verifyKeyBundle({ ...signed, signature: "zz" }, expected)).toBe(false)
		expect(verifyKeyBundle({ ...signed, signature: "00" }, expected)).toBe(false)
		expect(
			verifyKeyBundle({ ...signed, publicKeys: { ...signed.publicKeys, x25519: "00" } }, expected),
		).toBe(false)
		expect(verifyKeyBundle({ ...signed, version: 3.5 }, expected)).toBe(false)
	})

	test("a trusted key that is not 32 bytes is a caller error", () => {
		expect(
			codeOf(() => verifyKeyBundle(signed, { ...expected, trustedSigningKey: new Uint8Array(31) })),
		).toBe("invalid-input")
	})

	test("a safety code is five groups of eight digits, and changes with the identity", () => {
		const code = safetyCode({ x25519: identity.x25519Public, ed25519: identity.ed25519Public })
		expect(code).toMatch(/^(\d{8} ){4}\d{8}$/)
		expect(code).not.toBe(
			safetyCode({ x25519: other().x25519Public, ed25519: other().ed25519Public }),
		)
		expect(concat(identity.x25519Public, identity.ed25519Public).length).toBe(64)
	})
})

function other() {
	return makeIdentity(rnd(27))
}
