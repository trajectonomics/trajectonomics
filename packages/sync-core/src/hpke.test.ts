import { describe, expect, test } from "bun:test"
import { codeOfAsync, counter } from "../scripts/test-support"
import { hpkeOpen, hpkeSeal, SUITE_1, SyncError, toHex, utf8, x25519PublicKey } from "./index"

const message = utf8("message")

describe("HPKE seal and open", () => {
	const recipientPrivate = counter(32).map((byte) => byte ^ 0x55)
	const recipientPublic = x25519PublicKey(recipientPrivate)
	const info = utf8("info")
	const ephemeral = (n: number): Uint8Array =>
		Uint8Array.from({ length: n }, (_, i) => (i * 11 + 5) & 0xff)

	test("opens to the same plaintext and is deterministic for a fixed ephemeral source", async () => {
		const sealed = await hpkeSeal({
			recipientPublicKey: recipientPublic,
			info,
			plaintext: message,
			random: ephemeral,
		})
		expect(sealed[0]).toBe(SUITE_1)
		const again = await hpkeSeal({
			recipientPublicKey: recipientPublic,
			info,
			plaintext: message,
			random: ephemeral,
		})
		expect(toHex(sealed)).toBe(toHex(again))
		expect(toHex(await hpkeOpen({ recipientPrivateKey: recipientPrivate, info, sealed }))).toBe(
			toHex(message),
		)
	})

	test("fails to open with the wrong info, a wrong recipient key, or tampering", async () => {
		const sealed = await hpkeSeal({
			recipientPublicKey: recipientPublic,
			info,
			plaintext: message,
			random: ephemeral,
		})
		expect(
			await codeOfAsync(
				hpkeOpen({ recipientPrivateKey: recipientPrivate, info: utf8("x"), sealed }),
			),
		).toBe("authentication-failed")
		const other = counter(32)
		await expect(hpkeOpen({ recipientPrivateKey: other, info, sealed })).rejects.toThrow(SyncError)
		const flipped = Uint8Array.from(sealed)
		flipped[flipped.length - 1] = (flipped[flipped.length - 1] ?? 0) ^ 1
		await expect(
			hpkeOpen({ recipientPrivateKey: recipientPrivate, info, sealed: flipped }),
		).rejects.toThrow(SyncError)
	})

	test("refuses bad lengths, an unknown suite and a short value", async () => {
		await expect(
			hpkeSeal({
				recipientPublicKey: new Uint8Array(31),
				info,
				plaintext: message,
				random: ephemeral,
			}),
		).rejects.toThrow(SyncError)
		await expect(
			hpkeSeal({
				recipientPublicKey: recipientPublic,
				info,
				plaintext: message,
				random: () => new Uint8Array(1),
			}),
		).rejects.toThrow(/random source/)
		await expect(
			hpkeOpen({ recipientPrivateKey: new Uint8Array(3), info, sealed: new Uint8Array(60) }),
		).rejects.toThrow(SyncError)
		const badSuite = Uint8Array.from(
			await hpkeSeal({
				recipientPublicKey: recipientPublic,
				info,
				plaintext: message,
				random: ephemeral,
			}),
		)
		badSuite[0] = 0x09
		expect(
			await codeOfAsync(
				hpkeOpen({ recipientPrivateKey: recipientPrivate, info, sealed: badSuite }),
			),
		).toBe("unsupported-suite")
		expect(
			await codeOfAsync(
				hpkeOpen({ recipientPrivateKey: recipientPrivate, info, sealed: new Uint8Array(10) }),
			),
		).toBe("ciphertext-too-short")
	})

	test("refuses a low-order recipient public key, whose shared secret would be all zero", async () => {
		expect(
			await codeOfAsync(
				hpkeSeal({
					recipientPublicKey: new Uint8Array(32),
					info,
					plaintext: message,
					random: ephemeral,
				}),
			),
		).toBe("invalid-input")
	})
})
