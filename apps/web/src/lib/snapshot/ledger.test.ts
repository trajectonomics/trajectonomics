import { describe, expect, test } from "bun:test"
import { snapshot as snapshotSchema } from "../contract"
import { ledgerState, missingLedgerSnapshot } from "./ledger"
import type { PlanParams } from "./params"

const PARAMS: PlanParams = {
	asOf: "2026-11-30",
	horizon: "2056-11-30",
	horizonFrom: null,
	scenarios: [],
	compare: null,
	birthDate: null,
	ages: [],
	monthly: false,
	carryIn: false,
	chance: null,
	allowances: null,
	futures: true,
	readPaths: false,
}

const MISSING = {
	code: "ledger_missing",
	exitCode: 4,
	message: "No ledger at /tmp/traj-home/traj.db.",
	hint: 'Run "openretire init" to create one.',
	details: { database: "/tmp/traj-home/traj.db" },
}

describe("ledgerState", () => {
	test("missing exactly when the accounts read carries ledger_missing", () => {
		const missing = missingLedgerSnapshot({ params: PARAMS, cliVersion: "0.0.0", error: MISSING })
		expect(ledgerState(missing)).toBe("missing")
		expect(snapshotSchema.safeParse(missing).success).toBe(true)
		expect(missing.reads.accounts.ok ? "" : missing.reads.accounts.error.details).toEqual({
			database: "/tmp/traj-home/traj.db",
		})
	})

	test("present when that read failed for another reason", () => {
		const other = missingLedgerSnapshot({
			params: PARAMS,
			cliVersion: "0.0.0",
			error: { ...MISSING, code: "permission_denied" },
		})
		expect(ledgerState(other)).toBe("present")
	})
})
