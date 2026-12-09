import { describe, expect, test } from "bun:test"
import type { Storage } from "./ports"
import { contractAccounts } from "./storage-contract-accounts"
import { bundleStub, change, envelopes, first, metaAt } from "./storage-contract-fixtures"
import { contractInvites } from "./storage-contract-invites"
import { contractLog } from "./storage-contract-log"
import { contractPruning } from "./storage-contract-pruning"
import { contractRetention } from "./storage-contract-retention"
import { contractRows } from "./storage-contract-rows"
import { SPACE_ID } from "./test-people"

/** Every port method, one behaviour, for every backend (relay ADR 0001, decision 3). Run it against each store. */
export function storageContract(name: string, makeStorage: () => Storage): void {
	describe(`storage contract: ${name}`, () => {
		contractLog(makeStorage)
		contractRows(makeStorage)
		contractRetention(makeStorage)
		contractPruning(makeStorage)
		contractAccounts(makeStorage)
		contractInvites(makeStorage)
		snapshotIsolation(makeStorage)
	})
}

type Snapshotting = { snapshot(): unknown; restoreSnapshot(snapshot: unknown): void }

/** A snapshot is a deep copy both ways: later writes don't reach it, and restoring it doesn't share its rows. */
function snapshotIsolation(makeStorage: () => Storage): void {
	const probe = makeStorage() as Storage & Partial<Snapshotting>
	if (typeof probe.snapshot !== "function" || typeof probe.restoreSnapshot !== "function") return
	test("a snapshot is a deep copy: writes after it don't reach it, and a restore doesn't share its rows", () => {
		const storage = makeStorage() as Storage & Snapshotting
		storage.account("acc-ana").putBundle(bundleStub(), "aa".repeat(16))
		const snapshot = storage.snapshot()
		storage.account("acc-ana").putBundle(bundleStub("bb"), "cc".repeat(16))
		expect(storage.account("acc-ana").get()?.generation).toBe("aa".repeat(16))
		storage.restoreSnapshot(snapshot)
		storage.account("acc-ana").restored("dd".repeat(16))
		storage.restoreSnapshot(snapshot)
		expect(storage.account("acc-ana").get()?.generation).toBe("aa".repeat(16))
	})
	test("a snapshot of a space's rows is a deep copy too: later changes and rate buckets don't reach it", () => {
		const storage = makeStorage() as Storage & Snapshotting
		const space = storage.space(SPACE_ID)
		space.create(metaAt(0, 0), first?.entry as never, envelopes)
		space.writeChanges([change(1, "b1")], 100)
		const snapshot = storage.snapshot()
		space.writeChanges([change(2, "b1")], 200)
		space.addRate("acc-ben", 3, 1)
		expect(space.current("b1")?.seq).toBe(2)
		storage.restoreSnapshot(snapshot)
		expect(storage.space(SPACE_ID).current("b1")?.seq).toBe(1)
		expect(storage.space(SPACE_ID).rateBuckets("acc-ben", 0)).toEqual([])
		storage.space(SPACE_ID).writeChanges([change(3, "b1")], 300)
		storage.restoreSnapshot(snapshot)
		expect(storage.space(SPACE_ID).current("b1")?.seq).toBe(1)
		expect(storage.space(SPACE_ID).history(-1, 0, 10)).toEqual([])
	})
}
