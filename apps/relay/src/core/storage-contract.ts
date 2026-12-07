import { describe, expect, test } from "bun:test"
import type { Storage } from "./ports"
import { contractAccounts } from "./storage-contract-accounts"
import { bundleStub } from "./storage-contract-fixtures"
import { contractLog } from "./storage-contract-log"
import { contractRetention } from "./storage-contract-retention"

/** Every port method, one behaviour, for every backend (relay ADR 0001, decision 3). Run it against each store. */
export function storageContract(name: string, makeStorage: () => Storage): void {
	describe(`storage contract: ${name}`, () => {
		contractLog(makeStorage)
		contractRetention(makeStorage)
		contractAccounts(makeStorage)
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
}
