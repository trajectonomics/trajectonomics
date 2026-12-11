import { describe, expect, test } from "bun:test"
import {
	decryptRecord,
	ed25519PublicKey,
	encryptRecord,
	fromBase64url,
	fromHex,
	type RecordState,
	toHex,
	verifyChange,
} from "@trajectonomics/sync-core"
import type { EngineStart } from "./input"
import type { WireChange } from "./output"
import { prepare } from "./push"
import type { Encrypt } from "./seal"
import { pullOf } from "./signed"
import { startEngine } from "./start"
import { ANA, anaSeed, BASE_CLOCK, depsAt, NOW_MS, pageOf, run } from "./support"
import { baseStart } from "./vector-start.test-helper"
import { workingOf } from "./working"

const txn = (id: string, amount: number): RecordState => ({
	type: "transaction",
	id,
	fields: { amount: [amount, BASE_CLOCK], memo: ["m", BASE_CLOCK] },
})

const bytes = (text: string | undefined): Uint8Array =>
	fromBase64url(text ?? "") ?? new Uint8Array()

const dirtyT1 = (start: EngineStart): EngineStart => ({
	...start,
	dirty: [{ type: "transaction", id: "t1" }],
})

describe("prepare-push", () => {
	test("a prepared change decrypts to its record, and its signature verifies", async () => {
		const start = baseStart()
		const [, output] = await run(startEngine(dirtyT1(start)), { client: "prepare-push" })
		expect(output.push?.keys).toEqual([{ type: "transaction", id: "t1" }])
		const wire = output.push?.changes[0] as WireChange
		const blind = bytes(wire.blind_id)
		const ciphertext = bytes(wire.ciphertext)
		const key = start.keys[0]
		const plain = decryptRecord({
			spaceKey: fromHex(key?.spaceKey ?? ""),
			indexKey: fromHex(key?.indexKey ?? ""),
			spaceId: fromHex(start.spaceId),
			epoch: 1,
			blindId: blind,
			ciphertext,
		})
		expect(plain.fields as unknown).toEqual(start.records[0]?.fields)
		const verified = verifyChange({
			publicKey: ed25519PublicKey(anaSeed()),
			signature: bytes(wire.signature),
			spaceId: fromHex(start.spaceId),
			author: ANA,
			epoch: 1,
			logHead: bytes(wire.log_head),
			blindId: blind,
			ciphertext,
			cause: undefined,
		})
		expect(verified).toBe(true)
	})

	test("a failed self-check sends nothing and leaves the batch unset", () => {
		const state = startEngine(dirtyT1(baseStart()))
		const tampering: Encrypt = (input) => {
			const sealed = encryptRecord(input)
			const ciphertext = sealed.ciphertext.slice()
			ciphertext[ciphertext.length - 1] = (ciphertext[ciphertext.length - 1] ?? 0) ^ 1
			return { blindId: sealed.blindId, ciphertext }
		}
		const output = prepare(workingOf(state), depsAt(NOW_MS), tampering)
		expect(output).toEqual({ problem: "self-check-failed" })
		expect(state.batch).toBeUndefined()
	})

	test("without a signer it sends nothing", () => {
		const { signer: _signer, ...rest } = baseStart()
		const state = startEngine(dirtyT1(rest as EngineStart))
		expect(prepare(workingOf(state), depsAt(NOW_MS))).toEqual({ problem: "not-set-up" })
	})

	test("an accepted push sets each record's base and cleans it; a stale one keeps it dirty", async () => {
		const prepared = await run(startEngine(dirtyT1(baseStart())), { client: "prepare-push" })
		const wire = prepared[1].push?.changes[0] as WireChange
		const blind = toHex(bytes(wire.blind_id))
		const accepted = await run(prepared[0], { relay: "push-accepted", seqs: [7] })
		expect(accepted[1].verdicts).toEqual([])
		expect(accepted[0].relaySeqs.get(blind)).toBe(7)
		expect(accepted[0].dirty.size).toBe(0)
		expect(accepted[0].cleanSincePush).toBe(false)
		const stale = await run(prepared[0], { relay: "push-stale", stale: [wire.blind_id] })
		expect(stale[1].verdicts).toEqual([{ verdict: "warned", problem: "stale" }])
		expect(stale[0].dirty.size).toBe(1)
		expect(stale[0].batch).toBeUndefined()
	})

	test("a device's own changes coming back are never held, even above 500", async () => {
		const base = baseStart()
		const extra = Array.from({ length: 598 }, (_, index) => txn(`x${index}`, index + 1))
		const records = [...base.records, ...extra]
		let state = startEngine({
			...base,
			records,
			dirty: records.map((record) => ({ type: record.type, id: record.id })),
		})
		const wires: WireChange[] = []
		let seq = base.highestSeq
		for (let batch = 0; batch < 2; batch++) {
			const [prepared, output] = await run(state, { client: "prepare-push" })
			const changes = output.push?.changes ?? []
			wires.push(...changes)
			const seqs = changes.map(() => {
				seq += 1
				return seq
			})
			state = (await run(prepared, { relay: "push-accepted", seqs }))[0]
		}
		expect(wires.length).toBe(600)
		const page = wires.map((wire, index) => pullOf(wire, base.highestSeq + 1 + index))
		const [after, out] = await run(state, {
			relay: "pull",
			response: pageOf(page, false, seq),
		})
		expect(out.verdicts.length).toBe(600)
		expect(out.verdicts.every((verdict) => verdict.verdict === "applied")).toBe(true)
		expect(after.held.length).toBe(0)
	}, 15_000)
})
