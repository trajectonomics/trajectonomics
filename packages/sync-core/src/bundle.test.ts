import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import {
	LABELS,
	makeAccountRootKey,
	makeIdentity,
	openIdentity,
	safetyCode,
	seal,
	sealIdentity,
	toHex,
	utf8,
	x25519PublicKey,
} from "./index"

const rnd =
	(seed: number) =>
	(n: number): Uint8Array =>
		Uint8Array.from({ length: n }, (_, i) => (i * 19 + seed) & 0xff)
const ark = rnd(1)(32)

describe("account root key and identity keys", () => {
	test("the root key is 32 bytes and an identity has public halves derived from its private halves", () => {
		expect(makeAccountRootKey(rnd(4)).length).toBe(32)
		const identity = makeIdentity(rnd(5))
		expect(toHex(identity.x25519Public)).toBe(toHex(x25519PublicKey(identity.x25519Private)))
		expect(identity.ed25519Public.length).toBe(32)
	})

	test("the identity opens under the ARK and rejects a wrong ARK, a bad length and a bad payload", () => {
		const identity = makeIdentity(rnd(6))
		const sealed = sealIdentity({ ark, identity, random: rnd(7) })
		const opened = openIdentity({ ark, encryptedIdentity: sealed })
		expect(toHex(opened.x25519Private)).toBe(toHex(identity.x25519Private))
		expect(toHex(opened.ed25519Public)).toBe(toHex(identity.ed25519Public))
		expect(codeOf(() => openIdentity({ ark: rnd(8)(32), encryptedIdentity: sealed }))).toBe(
			"authentication-failed",
		)
		// Hex from a relay is lowercase only (ADR 0011, decision 4): the same bytes in uppercase are refused.
		expect(codeOf(() => openIdentity({ ark, encryptedIdentity: sealed.toUpperCase() }))).toBe(
			"bad-character",
		)
		expect(codeOf(() => sealIdentity({ ark: new Uint8Array(31), identity, random: rnd(9) }))).toBe(
			"invalid-input",
		)
		const shortPayload = toHex(
			seal({
				key: ark,
				plaintext: new Uint8Array(10),
				aad: utf8(LABELS.identity),
				random: rnd(10),
			}),
		)
		expect(codeOf(() => openIdentity({ ark, encryptedIdentity: shortPayload }))).toBe(
			"invalid-input",
		)
	})
})

describe("safety code", () => {
	test("refuses an X25519 or Ed25519 public key that is not 32 bytes", () => {
		const identity = makeIdentity(rnd(15))
		expect(
			codeOf(() => safetyCode({ x25519: new Uint8Array(31), ed25519: identity.ed25519Public })),
		).toBe("invalid-input")
		expect(
			codeOf(() => safetyCode({ x25519: identity.x25519Public, ed25519: new Uint8Array(33) })),
		).toBe("invalid-input")
	})
})
