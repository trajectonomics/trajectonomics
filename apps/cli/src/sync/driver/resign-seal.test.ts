import { describe, expect, test } from "bun:test"
import {
	canonicalize,
	decryptRecord,
	ed25519PublicKey,
	encryptRecord,
	equalBytes,
	formatClock,
	fromHex,
	type PulledChange,
	type RecordPlaintext,
	signChange,
	verifyChange,
} from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { cryptoRandom } from "../random"
import { batchesOf } from "./resign-batch"
import type { ReadyChange } from "./resign-classify"
import { type SealContext, type SealedChange, sealChanges } from "./resign-seal"

const SPACE = "ab".repeat(16)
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

function readyChange(): ReadyChange & { readonly seq: number } {
	const fields = { memo: ["hi", CLOCK] }
	const sealed = encryptRecord({
		spaceKey: keys1.spaceKey,
		indexKey: keys1.indexKey,
		spaceId: fromHex(SPACE),
		epoch: 1,
		type: "ledger.transaction",
		id: "tx1",
		fields,
		device: "00000000000000b0",
		random: cryptoRandom,
	})
	const signature = signChange({
		ed25519Seed: boSeed,
		spaceId: fromHex(SPACE),
		author: "bo",
		epoch: 1,
		logHead: fromHex(HEAD1),
		blindId: sealed.blindId,
		ciphertext: sealed.ciphertext,
		cause: undefined,
	})
	const plain: RecordPlaintext = {
		v: 1,
		type: "ledger.transaction",
		id: "tx1",
		fields,
		device: "00000000000000b0",
	}
	return {
		seq: 7,
		plain,
		change: {
			seq: 7,
			blind_id: sealed.blindId,
			epoch: 1,
			author: "bo",
			log_head: fromHex(HEAD1),
			ciphertext: sealed.ciphertext,
			signature,
		},
	}
}

const ctx: SealContext = {
	spaceId: SPACE,
	epoch: 2,
	head: HEAD2,
	keys: keys2,
	signerSeed: anaSeed,
	author: "ana",
	random: cryptoRandom,
}

function fakeSealed(ciphertextLength: number, fill: number): SealedChange {
	const source: PulledChange = {
		seq: fill,
		blind_id: new Uint8Array(16).fill(fill),
		epoch: 1,
		author: "bo",
		log_head: fromHex(HEAD1),
		ciphertext: new Uint8Array(41),
		signature: new Uint8Array(64),
	}
	return {
		source,
		push: {
			blind_id: source.blind_id,
			base_seq: fill,
			epoch: 2,
			log_head: fromHex(HEAD2),
			ciphertext: new Uint8Array(ciphertextLength).fill(fill),
			signature: new Uint8Array(64),
			cause: 2,
		},
	}
}

describe("sealChanges", () => {
	test("the new ciphertext decrypts to the same canonical plaintext", () => {
		const ready = readyChange()
		const sealed = sealChanges(ctx, [ready], 2)
		if (isAppError(sealed)) throw new Error(`sealing was refused: ${sealed.body.code}`)
		expect(sealed.unreadable).toBe(0)
		const push = sealed.sealed[0]?.push
		if (push === undefined) throw new Error("nothing was sealed")
		const plain = decryptRecord({
			spaceKey: keys2.spaceKey,
			indexKey: keys2.indexKey,
			spaceId: fromHex(SPACE),
			epoch: 2,
			blindId: push.blind_id,
			ciphertext: push.ciphertext,
		})
		expect(canonicalize(plain)).toBe(canonicalize(ready.plain))
	})

	test("the signature verifies with the entry as cause, at the scanned base seq and blind id", () => {
		const ready = readyChange()
		const sealed = sealChanges(ctx, [ready], 2)
		if (isAppError(sealed)) throw new Error(`sealing was refused: ${sealed.body.code}`)
		const push = sealed.sealed[0]?.push
		if (push === undefined) throw new Error("nothing was sealed")
		expect(push.base_seq).toBe(ready.seq)
		expect(push.cause).toBe(2)
		expect(push.epoch).toBe(2)
		expect(equalBytes(push.blind_id, ready.change.blind_id)).toBe(true)
		expect(
			verifyChange({
				publicKey: ed25519PublicKey(anaSeed),
				signature: push.signature,
				spaceId: fromHex(SPACE),
				author: "ana",
				epoch: 2,
				logHead: push.log_head,
				blindId: push.blind_id,
				ciphertext: push.ciphertext,
				cause: 2,
			}),
		).toBe(true)
	})
})

describe("batchesOf", () => {
	test("splits at the change count", () => {
		const items = [1, 2, 3, 4, 5].map((fill) => fakeSealed(10, fill))
		const batches = batchesOf(items, { pushChanges: 2, pushBytes: 1_000_000 })
		expect(batches.map((batch) => batch.length)).toEqual([2, 2, 1])
	})

	test("splits at the byte limit", () => {
		const items = [fakeSealed(600, 1), fakeSealed(600, 2), fakeSealed(100, 3)]
		const batches = batchesOf(items, { pushChanges: 500, pushBytes: 1000 })
		expect(batches.map((batch) => batch.length)).toEqual([1, 2])
		expect(batches[1]?.reduce((sum, item) => sum + item.push.ciphertext.length, 0)).toBe(700)
	})
})
