import { describe, expect, test } from "bun:test"
import { codeOfAsync } from "../scripts/test-support"
import { concat, lengthPrefixed, u32be, utf8 } from "./bytes"
import {
	envelopeInfo,
	fromHex,
	hpkeSeal,
	keyCommit,
	LABELS,
	openEnvelope,
	sealEnvelope,
	toHex,
	x25519PublicKey,
} from "./index"

const rnd =
	(seed: number) =>
	(n: number): Uint8Array =>
		Uint8Array.from({ length: n }, (_, i) => (i * 13 + seed) & 0xff)
const spaceId = rnd(1)(16)
const spaceKey = rnd(2)(32)
const indexKey = rnd(3)(32)
const recipientPrivate = rnd(4)(32)
const recipientPublic = x25519PublicKey(recipientPrivate)

describe("envelope info and key commitment", () => {
	test("info is envelope label ‖ space id ‖ epoch u32BE ‖ u16-prefixed recipient id", () => {
		const info = envelopeInfo({ spaceId, epoch: 7, recipientId: "acct" })
		expect(toHex(info)).toBe(
			toHex(concat(utf8(LABELS.envelope), spaceId, u32be(7), lengthPrefixed("acct"))),
		)
	})

	test("the commitment is SHA-256 over the key commit label, space, epoch and both keys", () => {
		const commit = keyCommit({ spaceId, epoch: 1, spaceKey, indexKey })
		expect(commit.length).toBe(32)
		expect(toHex(commit)).toBe(toHex(keyCommit({ spaceId, epoch: 1, spaceKey, indexKey })))
		expect(toHex(commit)).not.toBe(toHex(keyCommit({ spaceId, epoch: 2, spaceKey, indexKey })))
		expect(toHex(commit)).not.toBe(
			toHex(keyCommit({ spaceId, epoch: 1, spaceKey: indexKey, indexKey: spaceKey })),
		)
	})

	test("refuses a space id, key or index of the wrong length", () => {
		expect(() => keyCommit({ spaceId: new Uint8Array(15), epoch: 1, spaceKey, indexKey })).toThrow(
			/space id/,
		)
		expect(() => keyCommit({ spaceId, epoch: 1, spaceKey: new Uint8Array(31), indexKey })).toThrow(
			/space key/,
		)
		expect(() => keyCommit({ spaceId, epoch: 1, spaceKey, indexKey: new Uint8Array(31) })).toThrow(
			/index key/,
		)
		expect(() => envelopeInfo({ spaceId: new Uint8Array(3), epoch: 1, recipientId: "a" })).toThrow(
			/space id/,
		)
	})
})

describe("envelope seal and open", () => {
	const commit = keyCommit({ spaceId, epoch: 3, spaceKey, indexKey })
	const args = { recipientId: "acct", spaceId, epoch: 3 }

	test("opens to the space key and index key the commitment covers", async () => {
		const envelope = await sealEnvelope({
			...args,
			recipientPublicKey: recipientPublic,
			spaceKey,
			indexKey,
			random: rnd(5),
		})
		expect(envelope[0]).toBe(0x01)
		const opened = await openEnvelope({
			...args,
			recipientPrivateKey: recipientPrivate,
			envelope,
			expectedCommit: commit,
		})
		expect(toHex(opened.spaceKey)).toBe(toHex(spaceKey))
		expect(toHex(opened.indexKey)).toBe(toHex(indexKey))
	})

	test("refuses keys that do not match the commitment", async () => {
		const envelope = await sealEnvelope({
			...args,
			recipientPublicKey: recipientPublic,
			spaceKey,
			indexKey,
			random: rnd(6),
		})
		const otherEpoch = keyCommit({ spaceId, epoch: 4, spaceKey, indexKey })
		expect(
			await codeOfAsync(
				openEnvelope({
					...args,
					recipientPrivateKey: recipientPrivate,
					envelope,
					expectedCommit: otherEpoch,
				}),
			),
		).toBe("commitment-mismatch")
		expect(
			await codeOfAsync(
				openEnvelope({
					...args,
					recipientPrivateKey: recipientPrivate,
					envelope,
					expectedCommit: new Uint8Array(3),
				}),
			),
		).toBe("commitment-mismatch")
	})

	test("fails to open for another recipient, another recipient id, or another epoch", async () => {
		const envelope = await sealEnvelope({
			...args,
			recipientPublicKey: recipientPublic,
			spaceKey,
			indexKey,
			random: rnd(7),
		})
		expect(
			await codeOfAsync(
				openEnvelope({
					...args,
					recipientPrivateKey: rnd(8)(32),
					envelope,
					expectedCommit: commit,
				}),
			),
		).toBe("authentication-failed")
		expect(
			await codeOfAsync(
				openEnvelope({
					...args,
					recipientId: "other",
					recipientPrivateKey: recipientPrivate,
					envelope,
					expectedCommit: commit,
				}),
			),
		).toBe("authentication-failed")
		expect(
			await codeOfAsync(
				openEnvelope({
					...args,
					epoch: 4,
					recipientPrivateKey: recipientPrivate,
					envelope,
					expectedCommit: commit,
				}),
			),
		).toBe("authentication-failed")
	})

	test("refuses keys of the wrong length when sealing", async () => {
		expect(
			await codeOfAsync(
				sealEnvelope({
					...args,
					recipientPublicKey: recipientPublic,
					spaceKey: new Uint8Array(31),
					indexKey,
					random: rnd(9),
				}),
			),
		).toBe("invalid-input")
		expect(
			await codeOfAsync(
				sealEnvelope({
					...args,
					recipientPublicKey: recipientPublic,
					spaceKey,
					indexKey: new Uint8Array(31),
					random: rnd(9),
				}),
			),
		).toBe("invalid-input")
	})

	test("refuses an envelope whose plaintext is not two keys", async () => {
		const short = await hpkeSeal({
			recipientPublicKey: recipientPublic,
			info: envelopeInfo({ spaceId, epoch: 3, recipientId: "acct" }),
			plaintext: fromHex("0102"),
			random: rnd(10),
		})
		expect(
			await codeOfAsync(
				openEnvelope({
					...args,
					recipientPrivateKey: recipientPrivate,
					envelope: short,
					expectedCommit: commit,
				}),
			),
		).toBe("invalid-input")
	})
})
