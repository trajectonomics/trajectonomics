import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import {
	blindId,
	canonicalize,
	decryptRecord,
	encryptRecord,
	fromHex,
	recordAad,
	recordKey,
	seal,
	toHex,
	utf8,
} from "./index"

const rnd =
	(seed: number) =>
	(n: number): Uint8Array =>
		Uint8Array.from({ length: n }, (_, i) => (i * 23 + seed) & 0xff)
const spaceId = rnd(1)(16)
const spaceKey = rnd(2)(32)
const indexKey = rnd(3)(32)
const epoch = 2
const fields = { amount: ["1050", 4], tags: ["a", "b"], count: 3, flag: true, none: null }
const device = "device-1"

function encrypted() {
	return encryptRecord({
		spaceKey,
		indexKey,
		spaceId,
		epoch,
		type: "account",
		id: "a1",
		fields,
		device,
		random: rnd(4),
	})
}

describe("record key and blind ids", () => {
	test("the record key is 32 bytes, differs from the space key, and checks the space key length", () => {
		expect(recordKey(spaceKey).length).toBe(32)
		expect(toHex(recordKey(spaceKey))).not.toBe(toHex(spaceKey))
		expect(codeOf(() => recordKey(new Uint8Array(31)))).toBe("invalid-input")
	})

	test("the blind id is 16 bytes and deterministic", () => {
		const blind = blindId(indexKey, "account", "a1")
		expect(blind.length).toBe(16)
		expect(toHex(blind)).toBe(toHex(blindId(indexKey, "account", "a1")))
		expect(toHex(blind)).not.toBe(toHex(blindId(indexKey, "account", "a2")))
	})

	test("the separator keeps ('ab','c') and ('a','bc') apart", () => {
		expect(toHex(blindId(indexKey, "ab", "c"))).not.toBe(toHex(blindId(indexKey, "a", "bc")))
	})

	test("refuses a type with a NUL byte and an index key of the wrong length", () => {
		expect(codeOf(() => blindId(indexKey, "a\u0000b", "c"))).toBe("invalid-input")
		expect(codeOf(() => blindId(new Uint8Array(31), "a", "c"))).toBe("invalid-input")
	})

	test("refuses a type or id with a lone surrogate, which would encode as U+FFFD and collide", () => {
		expect(codeOf(() => blindId(indexKey, "a\ud800", "c"))).toBe("invalid-input")
		expect(codeOf(() => blindId(indexKey, "a", "\udc00"))).toBe("invalid-input")
		expect(toHex(blindId(indexKey, "a", "\u{1f600}"))).toHaveLength(32)
	})

	test("the AAD is suite ‖ space id ‖ epoch ‖ blind id", () => {
		const blind = blindId(indexKey, "account", "a1")
		expect(toHex(recordAad(spaceId, 258, blind))).toBe(`01${toHex(spaceId)}00000102${toHex(blind)}`)
		expect(codeOf(() => recordAad(new Uint8Array(15), 1, blind))).toBe("invalid-input")
		expect(codeOf(() => recordAad(spaceId, 1, new Uint8Array(15)))).toBe("invalid-input")
	})
})

describe("record encryption", () => {
	test("round-trips the type, id, fields and device, and the plaintext is canonical JSON", () => {
		const { blindId: blind, ciphertext } = encrypted()
		const record = decryptRecord({ spaceKey, indexKey, spaceId, epoch, blindId: blind, ciphertext })
		expect(record).toEqual({ v: 1, type: "account", id: "a1", fields, device })
		expect(canonicalize({ v: 1, type: "account", id: "a1", fields, device })).toBe(
			'{"device":"device-1","fields":{"amount":["1050",4],"count":3,"flag":true,"none":null,"tags":["a","b"]},"id":"a1","type":"account","v":1}',
		)
	})

	test("refuses a wrong space key, a wrong space, a wrong epoch or a moved blind id", () => {
		const { blindId: blind, ciphertext } = encrypted()
		const base = { spaceKey, indexKey, spaceId, epoch, blindId: blind, ciphertext }
		expect(codeOf(() => decryptRecord({ ...base, spaceKey: rnd(5)(32) }))).toBe(
			"authentication-failed",
		)
		expect(codeOf(() => decryptRecord({ ...base, spaceId: rnd(6)(16) }))).toBe(
			"authentication-failed",
		)
		expect(codeOf(() => decryptRecord({ ...base, epoch: epoch + 1 }))).toBe("authentication-failed")
		expect(
			codeOf(() => decryptRecord({ ...base, blindId: blindId(indexKey, "account", "a2") })),
		).toBe("authentication-failed")
	})

	test("refuses a wrong index key, because the blind id no longer reproduces", () => {
		const { blindId: blind, ciphertext } = encrypted()
		expect(
			codeOf(() =>
				decryptRecord({
					spaceKey,
					indexKey: rnd(7)(32),
					spaceId,
					epoch,
					blindId: blind,
					ciphertext,
				}),
			),
		).toBe("blind-id-mismatch")
	})

	test("refuses a record whose plaintext type and id do not reproduce its blind id", () => {
		const claimed = blindId(indexKey, "account", "a2")
		const plaintext = utf8(canonicalize({ v: 1, type: "account", id: "a1", fields: {}, device }))
		const ciphertext = seal({
			key: recordKey(spaceKey),
			plaintext,
			aad: recordAad(spaceId, epoch, claimed),
			random: rnd(8),
		})
		expect(
			codeOf(() =>
				decryptRecord({ spaceKey, indexKey, spaceId, epoch, blindId: claimed, ciphertext }),
			),
		).toBe("blind-id-mismatch")
	})

	test("refuses plaintext that is not a record", () => {
		const blind = blindId(indexKey, "account", "a1")
		const cases = [
			"not json",
			'{"v":2,"type":"account","id":"a1","fields":{},"device":"d"}',
			'{"v":1,"type":"account","id":"a1","fields":[],"device":"d"}',
			'{"v":1,"type":"account","id":"a1","fields":null,"device":"d"}',
			'{"v":1,"type":"account","id":"a1","fields":{},"device":1}',
			"[1,2]",
			"null",
		]
		for (const text of cases) {
			const ciphertext = seal({
				key: recordKey(spaceKey),
				plaintext: utf8(text),
				aad: recordAad(spaceId, epoch, blind),
				random: rnd(9),
			})
			expect(
				codeOf(() =>
					decryptRecord({ spaceKey, indexKey, spaceId, epoch, blindId: blind, ciphertext }),
				),
			).toBe("invalid-plaintext")
		}
	})

	test("refuses plaintext bytes that are not UTF-8", () => {
		const blind = blindId(indexKey, "account", "a1")
		const ciphertext = seal({
			key: recordKey(spaceKey),
			plaintext: fromHex("ff"),
			aad: recordAad(spaceId, epoch, blind),
			random: rnd(10),
		})
		expect(
			codeOf(() =>
				decryptRecord({ spaceKey, indexKey, spaceId, epoch, blindId: blind, ciphertext }),
			),
		).toBe("invalid-plaintext")
	})

	test("refuses a blind id of the wrong length", () => {
		const { ciphertext } = encrypted()
		expect(
			codeOf(() =>
				decryptRecord({
					spaceKey,
					indexKey,
					spaceId,
					epoch,
					blindId: new Uint8Array(3),
					ciphertext,
				}),
			),
		).toBe("invalid-input")
	})
})
