import { describe, expect, test } from "bun:test"
import { codeOf, codeOfAsync } from "../scripts/test-support"
import {
	LABELS,
	makeAccountRootKey,
	makeIdentity,
	openIdentity,
	openPasswordWrap,
	type PasswordWrap,
	SUITE_1_ARGON2,
	seal,
	sealIdentity,
	toHex,
	unwrapArkWithPassword,
	utf8,
	wrapArkWithPassword,
	x25519PublicKey,
} from "./index"

const rnd =
	(seed: number) =>
	(n: number): Uint8Array =>
		Uint8Array.from({ length: n }, (_, i) => (i * 19 + seed) & 0xff)
const ark = rnd(1)(32)
const accountId = "01900000-0000-7000-8000-00000000abcd"
const SMALL = { m: 8192, t: 1, p: 1 }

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

describe("password wrap", () => {
	test("suite 1 parameters: wraps and unwraps with the right password", async () => {
		const wrap = await wrapArkWithPassword({
			ark,
			password: "correct horse",
			accountId,
			random: rnd(11),
		})
		expect(wrap.argon2).toEqual(SUITE_1_ARGON2)
		expect(toHex(await unwrapArkWithPassword({ wrap, password: "correct horse", accountId }))).toBe(
			toHex(ark),
		)
	})

	test("refuses a wrong password and a different account id", async () => {
		const wrap = await wrapArkWithPassword({
			ark,
			password: "right",
			accountId,
			params: SMALL,
			random: rnd(12),
		})
		expect(
			await codeOfAsync(openPasswordWrap({ wrap, password: "wrong", accountId, params: SMALL })),
		).toBe("authentication-failed")
		expect(
			await codeOfAsync(
				openPasswordWrap({ wrap, password: "right", accountId: "other", params: SMALL }),
			),
		).toBe("authentication-failed")
	})

	test("a device clamps the stored parameters, so a small test wrap does not open through it", async () => {
		const wrap = await wrapArkWithPassword({
			ark,
			password: "right",
			accountId,
			params: SMALL,
			random: rnd(13),
		})
		expect(await codeOfAsync(unwrapArkWithPassword({ wrap, password: "right", accountId }))).toBe(
			"authentication-failed",
		)
		expect(
			toHex(await openPasswordWrap({ wrap, password: "right", accountId, params: SMALL })),
		).toBe(toHex(ark))
	})

	test("the device clamps stored parameters above the ceiling by refusing them", async () => {
		const wrap: PasswordWrap = {
			kind: "password",
			argon2: { m: 2 ** 21, t: 3, p: 1 },
			salt: "00".repeat(16),
			sealed: "00".repeat(60),
		}
		expect(await codeOfAsync(unwrapArkWithPassword({ wrap, password: "x", accountId }))).toBe(
			"argon2-params",
		)
	})

	test("refuses a salt of the wrong length", async () => {
		const wrap: PasswordWrap = { kind: "password", argon2: SMALL, salt: "00", sealed: "00" }
		expect(
			await codeOfAsync(openPasswordWrap({ wrap, password: "x", accountId, params: SMALL })),
		).toBe("invalid-input")
	})

	test("refuses an ARK of the wrong length", async () => {
		expect(
			await codeOfAsync(
				wrapArkWithPassword({
					ark: new Uint8Array(31),
					password: "x",
					accountId,
					params: SMALL,
					random: rnd(14),
				}),
			),
		).toBe("invalid-input")
	})
})
