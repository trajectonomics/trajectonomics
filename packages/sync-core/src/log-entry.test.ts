import { describe, expect, test } from "bun:test"
import { fixed } from "../scripts/vectors/helpers"
import { add, buildLog, genesis, publicKeysOf } from "../scripts/vectors/log-builder"
import {
	entryHash,
	fromHex,
	GENESIS_PREV_HASH,
	type LogEntry,
	signEntry,
	toHex,
	unsignedOf,
	verifyEntry,
} from "./index"

const [owner, bo] = buildLog([genesis("ana"), add("ana", "bo", "writer", "all", 1)]) as [
	LogEntry,
	LogEntry,
]
const ownerKey = fromHex(publicKeysOf("ana").ed25519)

describe("membership entries", () => {
	test("an entry verifies under its author's key and not under another", () => {
		expect(verifyEntry({ entry: bo, publicKey: ownerKey })).toBe(true)
		expect(verifyEntry({ entry: bo, publicKey: fromHex(publicKeysOf("bo").ed25519) })).toBe(false)
	})

	test("a changed field breaks the signature", () => {
		expect(verifyEntry({ entry: { ...bo, epoch: 2 }, publicKey: ownerKey })).toBe(false)
	})

	test("a malformed signature, or a body that has no JCS form, verifies as false and never throws", () => {
		expect(verifyEntry({ entry: { ...bo, signature: "zz" }, publicKey: ownerKey })).toBe(false)
		const fraction = { ...bo, body: { ...bo.body, ratio: 1.5 } } as LogEntry
		expect(verifyEntry({ entry: fraction, publicKey: ownerKey })).toBe(false)
	})

	test("the entry hash is 32 bytes, changes with the signature, and is what the next entry names", () => {
		expect(entryHash(owner)).toHaveLength(32)
		expect(bo.prev_hash).toBe(toHex(entryHash(owner)))
		const resigned = { ...owner, signature: toHex(fixed("other signature", 64)) }
		expect(toHex(entryHash(resigned))).not.toBe(toHex(entryHash(owner)))
	})

	test("the unsigned form keeps only the fields the entry sets, and genesis has a zero prev_hash", () => {
		const leave = buildLog([
			genesis("ana"),
			add("ana", "bo", "writer", "all", 1),
			{
				by: "bo",
				kind: "leave",
				body: {},
				epoch: 1,
			},
		])[2] as LogEntry
		expect(Object.keys(unsignedOf(leave))).not.toContain("envelopes_hash")
		expect(Object.keys(unsignedOf(leave))).not.toContain("key_commit")
		expect(Object.keys(unsignedOf(owner))).toContain("envelopes_hash")
		expect(owner.prev_hash).toBe(GENESIS_PREV_HASH)
		expect(GENESIS_PREV_HASH).toHaveLength(64)
	})

	test("signEntry produces the entry that verifyEntry accepts", () => {
		const again = signEntry({
			entry: unsignedOf(owner),
			ed25519Seed: fixed("log identity seed ana", 32),
		})
		expect(again).toEqual(owner)
	})
})
