import { describe, expect, test } from "bun:test"
import {
	type PulledChange,
	type PullResponse,
	toBase64url,
	validatePullResponse,
} from "@trajectonomics/sync-core"
import type { WireChange } from "../engine"
import { cryptoRandom } from "../random"
import { pullWire, pushChangeOf } from "./wire"

function change(seq: number, extra: Partial<PulledChange> = {}): PulledChange {
	return {
		seq,
		blind_id: cryptoRandom(16),
		epoch: 1,
		author: "local",
		log_head: cryptoRandom(32),
		ciphertext: cryptoRandom(64),
		signature: cryptoRandom(64),
		...extra,
	}
}

describe("pullWire", () => {
	test("the wire JSON the engine validates gives back the decoded reply", () => {
		const reply: PullResponse = {
			changes: [change(1), change(2, { cause: "restore" }), change(5, { cause: 3 })],
			cursor: 5,
			more: true,
		}
		const checked = validatePullResponse(pullWire(reply))
		expect(checked).toEqual({ ok: true, value: reply })
	})

	test("an empty page keeps its cursor and its more flag", () => {
		const reply: PullResponse = { changes: [], cursor: 7, more: false }
		expect(validatePullResponse(pullWire(reply))).toEqual({ ok: true, value: reply })
	})
})

describe("pushChangeOf", () => {
	test("decodes the engine's base64url fields back to the bytes the client sends", () => {
		const blind = cryptoRandom(32)
		const head = cryptoRandom(32)
		const ciphertext = cryptoRandom(64)
		const signature = cryptoRandom(64)
		const wire: WireChange = {
			blind_id: toBase64url(blind),
			base_seq: 3,
			epoch: 1,
			log_head: toBase64url(head),
			ciphertext: toBase64url(ciphertext),
			signature: toBase64url(signature),
		}
		expect(pushChangeOf(wire)).toEqual({
			blind_id: blind,
			base_seq: 3,
			epoch: 1,
			log_head: head,
			ciphertext,
			signature,
		})
	})
})
