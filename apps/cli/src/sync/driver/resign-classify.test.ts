import { describe, expect, test } from "bun:test"
import {
	ed25519PublicKey,
	encryptRecord,
	formatClock,
	fromHex,
	type PulledChange,
	signChange,
} from "@trajectonomics/sync-core"
import { cryptoRandom } from "../random"
import { type Classified, type ClassifyInput, classifyChanges } from "./resign-classify"

const SPACE = "ab".repeat(16)
const HEAD0 = "00".repeat(32)
const HEAD1 = "11".repeat(32)
const HEAD2 = "22".repeat(32)
const filled = (value: number): Uint8Array => new Uint8Array(32).fill(value)
const keys1 = { spaceKey: filled(1), indexKey: filled(2) }
const keys2 = { spaceKey: filled(3), indexKey: keys1.indexKey }
const boSeed = filled(7)
const anaSeed = filled(9)
const CLOCK = formatClock({
	ms: Date.parse("2026-01-02T00:00:00.000Z"),
	counter: 0,
	device: "00000000000000b0",
})

function makeChange(options: {
	readonly seq?: number
	readonly epoch?: number
	readonly head?: string
	readonly signSeed?: Uint8Array
	readonly deleted?: boolean
	readonly tamper?: boolean
}): PulledChange {
	const epoch = options.epoch ?? 1
	const keys = epoch === 2 ? keys2 : keys1
	const fields = options.deleted === true ? { deleted: [true, CLOCK] } : { memo: ["hi", CLOCK] }
	const sealed = encryptRecord({
		spaceKey: keys.spaceKey,
		indexKey: keys.indexKey,
		spaceId: fromHex(SPACE),
		epoch,
		type: "ledger.transaction",
		id: "tx1",
		fields,
		device: "00000000000000b0",
		random: cryptoRandom,
	})
	const ciphertext = sealed.ciphertext.slice()
	if (options.tamper === true) ciphertext[ciphertext.length - 1] = (ciphertext.at(-1) ?? 0) ^ 1
	const head = options.head ?? HEAD1
	const signature = signChange({
		ed25519Seed: options.signSeed ?? boSeed,
		spaceId: fromHex(SPACE),
		author: "bo",
		epoch,
		logHead: fromHex(head),
		blindId: sealed.blindId,
		ciphertext,
		cause: undefined,
	})
	return {
		seq: options.seq ?? 1,
		blind_id: sealed.blindId,
		epoch,
		author: "bo",
		log_head: fromHex(head),
		ciphertext,
		signature,
	}
}

function classify(
	changes: readonly PulledChange[],
	overrides: Partial<ClassifyInput> = {},
): Classified {
	return classifyChanges({
		spaceId: SPACE,
		n: 2,
		knownHeads: [HEAD0, HEAD1, HEAD2],
		pendingSeqs: new Set(),
		formerKeys: new Map([["bo", ed25519PublicKey(boSeed)]]),
		keys: new Map([[1, keys1]]),
		changes,
		...overrides,
	})
}

describe("classifyChanges", () => {
	test("a tombstone is ready, with its deleted field", () => {
		const out = classify([makeChange({ deleted: true })])
		expect(out).toMatchObject({ skipped: 0, unreadable: 0 })
		expect(out.ready).toHaveLength(1)
		expect(out.ready[0]?.plain.fields["deleted"]).toEqual([true, CLOCK])
	})

	test("an unknown head is unreadable", () => {
		const out = classify([makeChange({ head: "33".repeat(32) })])
		expect(out).toMatchObject({ ready: [], skipped: 0, unreadable: 1 })
	})

	test("a head at or after the entry is unreadable", () => {
		const out = classify([makeChange({ head: HEAD2 })])
		expect(out).toMatchObject({ ready: [], skipped: 0, unreadable: 1 })
	})

	test("a forged signature is unreadable", () => {
		const out = classify([makeChange({ signSeed: anaSeed })])
		expect(out).toMatchObject({ ready: [], skipped: 0, unreadable: 1 })
	})

	test("a missing epoch key is unreadable", () => {
		const out = classify([makeChange({ epoch: 2 })])
		expect(out).toMatchObject({ ready: [], skipped: 0, unreadable: 1 })
	})

	test("an undecryptable change is unreadable", () => {
		const out = classify([makeChange({ tamper: true })])
		expect(out).toMatchObject({ ready: [], skipped: 0, unreadable: 1 })
	})

	test("a pending seq is skipped, not vouched for", () => {
		const out = classify([makeChange({ seq: 4 })], { pendingSeqs: new Set([4]) })
		expect(out).toMatchObject({ ready: [], skipped: 1, unreadable: 0 })
	})
})
