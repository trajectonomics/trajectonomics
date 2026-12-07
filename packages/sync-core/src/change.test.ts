import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import {
	blindId,
	changeMessage,
	ed25519PublicKey,
	encryptRecord,
	signChange,
	utf8,
	verifyChange,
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

describe("change signatures", () => {
	const seed = rnd(11)(32)
	const publicKey = ed25519PublicKey(seed)
	const logHead = rnd(12)(32)
	const blind = blindId(indexKey, "account", "a1")
	const { ciphertext } = encrypted()
	const base = {
		spaceId,
		author: "acct",
		epoch,
		logHead,
		blindId: blind,
		ciphertext,
		cause: undefined,
	}

	test("the signed bytes are change label ‖ space ‖ u16 author ‖ epoch ‖ log head ‖ blind id ‖ SHA-256(ciphertext) ‖ cause", () => {
		const message = changeMessage(base)
		expect(message.length).toBe(
			utf8("trajectonomics sync v1 change").length + 16 + (2 + 4) + 4 + 32 + 16 + 32 + 1,
		)
		expect(message.slice(-1)).toEqual(Uint8Array.of(0x00))
	})

	test("the cause is one tag byte, then u32be for a log entry number", () => {
		const tail = (cause: number | "restore") => changeMessage({ ...base, cause }).slice(-5)
		expect(changeMessage({ ...base, cause: "restore" }).slice(-1)).toEqual(Uint8Array.of(0x02))
		expect(tail(5)).toEqual(Uint8Array.of(0x01, 0, 0, 0, 5))
		expect(tail(0xffffffff)).toEqual(Uint8Array.of(0x01, 0xff, 0xff, 0xff, 0xff))
		expect(changeMessage({ ...base, cause: 0 }).slice(-5)).toEqual(Uint8Array.of(0x01, 0, 0, 0, 0))
	})

	test("a cause that is not an integer in 0..0xFFFFFFFF is refused as invalid input", () => {
		for (const cause of [-1, 1.5, Number.NaN, 0x100000000]) {
			expect(codeOf(() => changeMessage({ ...base, cause }))).toBe("invalid-input")
		}
	})

	test("a signature covers the cause: one made without it fails once a cause is added", () => {
		const signed = signChange({ ed25519Seed: seed, ...base })
		expect(verifyChange({ publicKey, signature: signed, ...base, cause: "restore" })).toBe(false)
		expect(verifyChange({ publicKey, signature: signed, ...base, cause: 5 })).toBe(false)
		const withCause = signChange({ ed25519Seed: seed, ...base, cause: 5 })
		expect(verifyChange({ publicKey, signature: withCause, ...base, cause: 5 })).toBe(true)
		expect(verifyChange({ publicKey, signature: withCause, ...base, cause: 6 })).toBe(false)
		expect(verifyChange({ publicKey, signature: withCause, ...base })).toBe(false)
	})

	test("a signature verifies and a change to any covered field does not", () => {
		const signature = signChange({ ed25519Seed: seed, ...base })
		expect(signature.length).toBe(64)
		expect(verifyChange({ publicKey, signature, ...base })).toBe(true)
		expect(verifyChange({ publicKey, signature, ...base, epoch: epoch + 1 })).toBe(false)
		expect(verifyChange({ publicKey, signature, ...base, author: "other" })).toBe(false)
		expect(verifyChange({ publicKey, signature, ...base, logHead: rnd(13)(32) })).toBe(false)
		expect(verifyChange({ publicKey, signature, ...base, ciphertext: rnd(14)(40) })).toBe(false)
		expect(verifyChange({ publicKey: rnd(15)(32), signature, ...base })).toBe(false)
	})

	test("refuses a log head, space id or blind id of the wrong length", () => {
		expect(codeOf(() => changeMessage({ ...base, logHead: new Uint8Array(31) }))).toBe(
			"invalid-input",
		)
		expect(codeOf(() => changeMessage({ ...base, spaceId: new Uint8Array(3) }))).toBe(
			"invalid-input",
		)
		expect(codeOf(() => changeMessage({ ...base, blindId: new Uint8Array(3) }))).toBe(
			"invalid-input",
		)
	})
})
