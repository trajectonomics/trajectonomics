import { describe, expect, test } from "bun:test"
import { type Envelope, envelopesHash, toHex, utf8 } from "./index"

const a: Envelope = { recipient: "acc-ana", epoch: 1, sealed: utf8("sealed a") }
const b: Envelope = { recipient: "acc-bo", epoch: 1, sealed: utf8("sealed b") }
const bLater: Envelope = { recipient: "acc-bo", epoch: 2, sealed: utf8("sealed b later") }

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
})
