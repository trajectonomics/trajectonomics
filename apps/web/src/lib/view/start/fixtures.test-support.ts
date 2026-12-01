import type { Snapshot } from "../../contract"
import { missingLedgerSnapshot } from "../../snapshot/ledger"
import type { PlanParams } from "../../snapshot/params"
import { account, BLANK_NET_WORTH, withLedger } from "./ledger-fixtures.test-support"

const PARAMS: PlanParams = {
	asOf: "2026-11-30",
	horizon: "2053-12-31",
	horizonFrom: null,
	scenarios: [],
	compare: null,
	birthDate: null,
	ages: [],
	monthly: false,
	carryIn: false,
	chance: null,
	allowances: null,
	futures: false,
	readPaths: false,
}

/** The Snapshot the server serves before a ledger exists: its accounts read holds `ledger_missing`. */
export function noLedger(): Snapshot {
	return missingLedgerSnapshot({
		params: PARAMS,
		cliVersion: "test",
		error: {
			code: "ledger_missing",
			exitCode: 4,
			message: "No ledger.",
			details: { database: "/home/me/.traj/traj.db" },
		},
	})
}

/** A Snapshot of a ledger with nothing in it: no accounts, no plans and a net worth of no rows. */
export function emptyLedger(): Snapshot {
	return withLedger(noLedger(), [], [], BLANK_NET_WORTH)
}

/** A Snapshot whose named read fails, as a failure answers. */
export function failedRead(
	name: "accounts" | "scenarios" | "netWorth",
	code = "database_busy",
): Snapshot {
	const snapshot = emptyLedger()
	const error = { code, exitCode: 2, message: "That read failed.", hint: "Try again." }
	return { ...snapshot, reads: { ...snapshot.reads, [name]: { argv: [], ok: false, error } } }
}

/** A Snapshot with the accounts and net worth a person makes with Savings 250000 and a card of 12000. */
export function twoAccounts(): Snapshot {
	return withLedger(
		noLedger(),
		[account("a-savings", "Savings", "asset"), account("a-card", "Card", "liability")],
		[],
		{
			asOf: "2026-11-30",
			firstTransactionDate: "2026-11-30",
			noTransactionsBefore: false,
			rows: [
				{
					account: { id: "a-savings", name: "Savings" },
					type: "asset",
					amount: "250000.00",
					currency: "THB",
				},
				{
					account: { id: "a-card", name: "Card" },
					type: "liability",
					amount: "-12000.00",
					currency: "THB",
				},
			],
			totals: [{ currency: "THB", amount: "238000.00" }],
		},
	)
}
