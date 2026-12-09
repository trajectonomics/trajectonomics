import { describe, expect, test } from "bun:test"
import { isAppError } from "../../errors"
import { snapshotOf } from "../engine"
import type { Candidate } from "../engine/types"
import { feed, newFeed } from "./feed"
import { type Loaded, loadEngine } from "./load"
import { persistEngine } from "./persist"
import { emptyRelay } from "./relay-stubs-testing"
import { saveEngine } from "./save"
import { depsOf, type Session } from "./session"
import { setUpLocal } from "./session-testing"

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

	test("a persist never runs while a push is in flight", async () => {
		const { session, loaded } = await deviceAndLoad()
		const inFlight = { ...loaded.state, batch: [] }
		expect(() => persistEngine(session.db, inFlight, loaded, {})).toThrow("a push is in flight")
	})
})
