import { describe, expect, test } from "bun:test"
import { fromHex, signDeletionNotice } from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { snapshotOf, startFromSnapshot } from "../engine"
import { keyOf } from "../engine/keys"
import type { Candidate } from "../engine/types"
import { readDevice, readSpace } from "../store/tables"
import { feed, newFeed } from "./feed"
import { type Loaded, loadEngine, secretsOf } from "./load"
import { persistEngine } from "./persist"
import { emptyRelay } from "./relay-stubs-testing"
import { saveEngine } from "./save"
import { depsOf, type Session } from "./session"
import { setUpLocal } from "./session-testing"
import { readStored } from "./tables-read"

async function deviceAndLoad(): Promise<{ readonly session: Session; readonly loaded: Loaded }> {
	const session = await setUpLocal(emptyRelay())
	if (isAppError(session)) throw new Error(JSON.stringify(session.body))
	const loaded = await loadEngine(session.db, session.keys, depsOf(session))
	if (isAppError(loaded)) throw new Error(JSON.stringify(loaded.body))
	return { session, loaded }
}

describe("persist round trip", () => {
	test("load, persist, load gives the same snapshot", async () => {
		const { session, loaded } = await deviceAndLoad()
		const before = snapshotOf(loaded.state)
		expect(await saveEngine(session.db, loaded.state, loaded, {})).toBeUndefined()
		const again = await loadEngine(session.db, session.keys, depsOf(session))
		if (isAppError(again)) throw new Error(JSON.stringify(again.body))
		expect(snapshotOf(again.state)).toEqual(before)
	})

	test("a dirty record and its clock survive a persist and a load", async () => {
		const { session, loaded } = await deviceAndLoad()
		const f = newFeed(loaded.state, depsOf(session))
		await feed(f, {
			client: "edit",
			type: "ledger.account",
			id: "acc-1",
			field: "name",
			value: "Cash",
			atMs: session.now(),
		})
		await saveEngine(session.db, f.state, loaded, {})
		const again = await loadEngine(session.db, session.keys, depsOf(session))
		if (isAppError(again)) throw new Error(JSON.stringify(again.body))
		expect(snapshotOf(again.state)).toEqual(snapshotOf(f.state))
		expect(snapshotOf(again.state).dirty).toEqual([{ type: "ledger.account", id: "acc-1" }])
	})

	test("a held change keeps its cause in the store, and loads back with it", async () => {
		const { session, loaded } = await deviceAndLoad()
		const held: Candidate = {
			seq: 5,
			author: "acc-bo",
			kind: "change",
			record: { type: "transaction", id: "t1", fields: { memo: ["restored", loaded.state.clock] } },
			cause: "restore",
		}
		await saveEngine(session.db, { ...loaded.state, held: [held] }, loaded, {})
		const again = await loadEngine(session.db, session.keys, depsOf(session))
		if (isAppError(again)) throw new Error(JSON.stringify(again.body))
		expect(again.state.held).toEqual([held])
	})

	test("an accepted owner's deletion notice survives a persist and a read back", async () => {
		const { session, loaded } = await deviceAndLoad()
		const notice = signDeletionNotice({
			spaceId: fromHex(loaded.state.spaceId),
			logHead: fromHex(loaded.state.logState.head),
			ed25519Seed: fromHex(session.keys.ed25519Seed),
		})
		const f = newFeed(loaded.state, depsOf(session))
		const out = await feed(f, { relay: "deletion", notice })
		expect(out.verdicts).toEqual([{ verdict: "applied" }])
		expect(f.state.deleted).toBe(true)
		persistEngine(session.db, f.state, loaded, {})
		const device = readDevice(session.db)
		const space = readSpace(session.db, f.state.spaceId)
		if (device === null || space === null) throw new Error("the persisted space is missing")
		const restored = startFromSnapshot(
			readStored(session.db, device, space).snapshot,
			secretsOf(session.keys),
		)
		expect(restored.deleted).toBe(true)
		const pull = await feed(newFeed(restored, depsOf(session)), {
			relay: "pull",
			response: { changes: [], cursor: 0, more: false },
		})
		expect(pull.verdicts).toEqual([{ verdict: "warned", problem: "space-deleted" }])
	})

	test("the origin of each applied record survives a persist and a load", async () => {
		const { session, loaded } = await deviceAndLoad()
		const key = keyOf("transaction", "t1")
		const origin = { author: "acc-bo", headN: 1 }
		const origins = new Map([[key, origin]])
		await saveEngine(session.db, { ...loaded.state, origins }, loaded, {})
		const again = await loadEngine(session.db, session.keys, depsOf(session))
		if (isAppError(again)) throw new Error(JSON.stringify(again.body))
		expect(again.state.origins).toEqual(origins)
		expect(snapshotOf(again.state).origins).toEqual({ [key]: origin })
	})

	test("a persist never runs while a push is in flight", async () => {
		const { session, loaded } = await deviceAndLoad()
		const inFlight = { ...loaded.state, batch: [] }
		expect(() => persistEngine(session.db, inFlight, loaded, {})).toThrow("a push is in flight")
	})
})
