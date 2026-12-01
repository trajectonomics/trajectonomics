import { describe, expect, test } from "bun:test"
import type { Snapshot } from "../../contract"
import { emptyLedger, noLedger } from "./fixtures.test-support"
import { ledgerPath } from "./welcome"

/** The no-ledger Snapshot with its accounts error details replaced. */
function withDetails(details: unknown): Snapshot {
	const snapshot = noLedger()
	const accounts = snapshot.reads.accounts
	if (accounts.ok) throw new Error("the fixture has no ledger")
	return {
		...snapshot,
		reads: {
			...snapshot.reads,
			accounts: { ...accounts, error: { ...accounts.error, details } },
		},
	}
}

describe("the ledger's path", () => {
	test("is the database the missing ledger states", () => {
		expect(ledgerPath(noLedger())).toBe("/home/me/.traj/traj.db")
	})

	test("is null when the details are absent or not a database path", () => {
		expect(ledgerPath(withDetails(undefined))).toBeNull()
		expect(ledgerPath(withDetails({ database: 5 }))).toBeNull()
		expect(ledgerPath(withDetails("a string"))).toBeNull()
	})

	test("is null when the ledger exists", () => {
		expect(ledgerPath(emptyLedger())).toBeNull()
	})
})
