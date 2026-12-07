import { describe, expect, test } from "bun:test"
import { codeOf, counter } from "../scripts/test-support"
import {
	type Envelope,
	envelopesHash,
	envelopesValid,
	SEALED_BYTES,
	SyncError,
	toHex,
} from "./index"

const sealed = (seed: number): Uint8Array => counter(SEALED_BYTES).map((byte) => byte ^ seed)
const a: Envelope = { recipient: "acc-ana", epoch: 1, sealed: sealed(1) }
const b: Envelope = { recipient: "acc-bo", epoch: 1, sealed: sealed(2) }
const bLater: Envelope = { recipient: "acc-bo", epoch: 2, sealed: sealed(3) }

describe("envelopesHash", () => {
	test("the order the envelopes are listed in does not change the hash", () => {
		expect(toHex(envelopesHash([a, b, bLater]))).toBe(toHex(envelopesHash([bLater, b, a])))
	})

	test("an envelope set holds every envelope's recipient, epoch and bytes", () => {
		expect(toHex(envelopesHash([a, b]))).not.toBe(toHex(envelopesHash([a, bLater])))
		expect(toHex(envelopesHash([a]))).not.toBe(toHex(envelopesHash([a, b])))
	})

	test("the hash of no envelopes is the SHA-256 of the empty string", () => {
		expect(toHex(envelopesHash([]))).toBe(
			"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
		)
	})

	test("every sealed value is exactly 113 bytes: a short or a merged one is refused", () => {
		const short: Envelope = { ...a, sealed: sealed(1).slice(1) }
		const merged: Envelope = { ...a, sealed: new Uint8Array([...sealed(1), ...sealed(2)]) }
		expect(envelopesValid([short])).toBe(false)
		expect(envelopesValid([merged])).toBe(false)
		expect(codeOf(() => envelopesHash([merged]))).toBe("invalid-input")
	})

	test("no (recipient, epoch) appears twice: a relay cannot send two keys for one epoch", () => {
		const twice: Envelope = { ...a, sealed: sealed(4) }
		expect(envelopesValid([a, twice])).toBe(false)
		expect(() => envelopesHash([a, twice])).toThrow(SyncError)
		expect(envelopesValid([a, bLater])).toBe(true)
	})

	test("the merged-envelope trick is refused: a:[1,2] + b:[3,4] is not one longer a", () => {
		const pair = [a, b]
		const joined = Uint8Array.from([...a.sealed, ...new TextEncoder().encode("\u0000\u0006acc-bo")])
		expect(envelopesValid(pair)).toBe(true)
		expect(envelopesValid([{ ...a, sealed: joined }])).toBe(false)
	})
})
