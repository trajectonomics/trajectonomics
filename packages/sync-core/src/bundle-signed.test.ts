import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import {
	bundleMessage,
	concat,
	type KeyBundle,
	LABELS,
	makeIdentity,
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

	test("signs over the bundle label and the canonical body, and verifies", () => {
		const signed = signKeyBundle({ bundle: body, ed25519Seed: identity.ed25519Seed })
		expect(verifyKeyBundle(signed)).toBe(true)
		expect(toHex(bundleMessage(body)).startsWith(toHex(utf8(LABELS.bundle)))).toBe(true)
		expect(bundleMessage(body).length).toBeGreaterThan(utf8(LABELS.bundle).length)
	})

	test("a change to any signed field, including version, fails verification", () => {
		const signed = signKeyBundle({ bundle: body, ed25519Seed: identity.ed25519Seed })
		expect(verifyKeyBundle({ ...signed, version: 4 })).toBe(false)
		expect(verifyKeyBundle({ ...signed, accountId: "other" })).toBe(false)
		expect(verifyKeyBundle({ ...signed, wraps: [] })).toBe(false)
	})

	test("a signature by another key fails, and a malformed signature is refused", () => {
		const other = makeIdentity(rnd(26))
		const forged = signKeyBundle({ bundle: body, ed25519Seed: other.ed25519Seed })
		expect(verifyKeyBundle({ ...forged, publicKeys: body.publicKeys })).toBe(false)
		expect(codeOf(() => verifyKeyBundle({ ...forged, signature: "zz" }))).toBe("invalid-input")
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
