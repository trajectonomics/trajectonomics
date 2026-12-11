import { describe, expect, test } from "bun:test"
import { type Clock, ed25519PublicKey, type RecordState, toHex } from "@trajectonomics/sync-core"
import { endStateOf } from "./end"
import type { EngineStart } from "./input"
import { keyOf } from "./keys"
import { type EngineSecrets, startFromSnapshot } from "./restore"
import { signedChange } from "./signed"
import { type EngineSnapshot, snapshotOf } from "./snapshot"
import { startEngine } from "./start"
import { ANA, anaSeed, FUTURE_CLOCK, LATER, pageOf, run } from "./support"
import { baseStart } from "./vector-start.test-helper"

/** The secrets a device reads on each run, taken from a start that holds them. */
function secretsOf(start: EngineStart): EngineSecrets {
	const signer = start.signer === undefined ? {} : { signer: start.signer }
	return { x25519: start.x25519, keys: start.keys, ...signer }
}

const memo = (id: string, text: string, clock: Clock): RecordState => ({
	type: "transaction",
	id,
	fields: { memo: [text, clock] },
})

describe("snapshot round trip", () => {
	test("a snapshot restarts the same engine: the same end state and the same snapshot", async () => {
		const base = baseStart()
		const start = startEngine({ ...base, dirty: [{ type: "transaction", id: "t1" }] })
		const logHead = start.logState.head
		const held = signedChange({
			seq: 5,
			record: memo("t1", "changed", LATER),
			start: base,
			logHead,
		})
		const future: RecordState = {
			type: "transaction",
			id: "t9",
			fields: { memo: ["late", FUTURE_CLOCK] },
		}
		const quarantined = signedChange({ seq: 6, record: future, start: base, logHead })
		const waited = signedChange({
			seq: 7,
			record: memo("t2", "zed", LATER),
			start: base,
			logHead,
			epoch: 2,
		})
		const afterHeld = await run(start, { relay: "pull", response: pageOf([held]) })
		const afterQuarantine = await run(afterHeld[0], {
			relay: "pull",
			response: pageOf([quarantined]),
		})
		const [state] = await run(afterQuarantine[0], { relay: "pull", response: pageOf([waited]) })

		const snapshot = JSON.parse(JSON.stringify(snapshotOf(state))) as EngineSnapshot
		expect(snapshot.held.map((item) => item.seq)).toEqual([5])
		expect(snapshot.quarantined.map((item) => item.seq)).toEqual([6])
		expect(snapshot.waiting.map((item) => item.seq)).toEqual([7])
		expect(snapshot.dirty).toEqual([{ type: "transaction", id: "t1" }])

		const restored = startFromSnapshot(snapshot, secretsOf(base))
		expect(endStateOf(restored)).toEqual(endStateOf(state))
		expect(snapshotOf(restored)).toEqual(snapshotOf(state))
	})

	test("a deleted space round-trips as deleted, and a snapshot without the field loads as not deleted", () => {
		const base = baseStart()
		const state = startEngine({ ...base, deleted: true })
		const snapshot = JSON.parse(JSON.stringify(snapshotOf(state))) as EngineSnapshot
		expect(snapshot.deleted).toBe(true)
		expect(startFromSnapshot(snapshot, secretsOf(base)).deleted).toBe(true)
		const old = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>
		delete old["deleted"]
		const restored = startFromSnapshot(old as unknown as EngineSnapshot, secretsOf(base))
		expect(restored.deleted).toBe(false)
		expect(snapshotOf(restored).deleted).toBe(false)
	})

	test("a snapshot holds no key, seed or private key", () => {
		const base = baseStart()
		const text = JSON.stringify(snapshotOf(startEngine(base)))
		const keys = base.keys[0]
		for (const secret of [base.x25519, keys?.spaceKey, keys?.indexKey, toHex(anaSeed())]) {
			expect(secret).toBeDefined()
			expect(text).not.toContain(secret ?? "")
		}
	})

	test("a snapshot that holds a bundle version restarts only with its trust anchor", () => {
		const base = baseStart()
		const trustedSigningKey = toHex(ed25519PublicKey(anaSeed()))
		const bundle = { accountId: ANA, trustedSigningKey, lastSeenVersion: 3 }
		const snapshot = JSON.parse(
			JSON.stringify(snapshotOf(startEngine({ ...base, bundle }))),
		) as EngineSnapshot
		expect(snapshot.bundleVersion).toBe(3)
		expect(() => startFromSnapshot(snapshot, secretsOf(base))).toThrow("no trust anchor")
		const restored = startFromSnapshot(snapshot, {
			...secretsOf(base),
			bundle: { accountId: ANA, trustedSigningKey },
		})
		expect(endStateOf(restored).bundleVersion).toBe(3)
	})

	test("the origin of each applied record round-trips through a snapshot, and an older snapshot loads with none", () => {
		const base = baseStart()
		const key = keyOf("transaction", "t1")
		const start = startEngine({ ...base, origins: { [key]: { author: ANA, headN: 1 } } })
		const snapshot = JSON.parse(JSON.stringify(snapshotOf(start))) as EngineSnapshot
		expect(snapshot.origins).toEqual({ [key]: { author: ANA, headN: 1 } })
		const restored = startFromSnapshot(snapshot, secretsOf(base))
		expect(restored.origins).toEqual(new Map([[key, { author: ANA, headN: 1 }]]))
		expect(snapshotOf(restored)).toEqual(snapshotOf(start))

		const old = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>
		delete old["origins"]
		expect(startFromSnapshot(old as unknown as EngineSnapshot, secretsOf(base)).origins.size).toBe(
			0,
		)
	})

	test("a held or quarantined change keeps its cause through a snapshot, and an older snapshot without one still loads", () => {
		const base = baseStart()
		const record = memo("t1", "restored", LATER)
		const held = { seq: 5, author: ANA, kind: "change" as const, record, cause: "restore" as const }
		const quarantined = { seq: 6, author: ANA, blind: "ab", record, cause: 4 }
		const start = startEngine({ ...base, held: [held], quarantined: [quarantined] })
		const snapshot = JSON.parse(JSON.stringify(snapshotOf(start))) as EngineSnapshot
		expect(snapshot.held).toEqual([held])
		expect(snapshot.quarantined).toEqual([quarantined])
		const restored = startFromSnapshot(snapshot, secretsOf(base))
		expect(restored.held).toEqual([held])
		expect(snapshotOf(restored)).toEqual(snapshotOf(start))

		const older: EngineSnapshot = {
			...snapshot,
			held: [{ seq: 5, author: ANA, kind: "change", record }],
		}
		const loaded = startFromSnapshot(older, secretsOf(base)).held
		expect(loaded).toEqual([{ seq: 5, author: ANA, kind: "change", record }])
		expect("cause" in (loaded[0] ?? {})).toBe(false)
	})
})
