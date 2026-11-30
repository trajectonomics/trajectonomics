import { type ErrorBody, SNAPSHOT_VERSION, type Snapshot } from "../contract"
import { chanceSourceOf } from "./chance-params"
import type { PlanParams } from "./params"

/** Whether a Snapshot's accounts read shows a ledger: `"missing"` only for the CLI's `ledger_missing`. */
export type LedgerState = "missing" | "present"

/** The ledger state a Snapshot holds, read from its accounts read alone. */
export function ledgerState(snapshot: Snapshot): LedgerState {
	const accounts = snapshot.reads.accounts
	return accounts.ok === false && accounts.error.code === "ledger_missing" ? "missing" : "present"
}

type MissingInput = {
	params: PlanParams
	cliVersion: string
	error: ErrorBody
}

/** The Snapshot served before a ledger exists: its reads all hold the accounts read's error envelope. */
export function missingLedgerSnapshot({ params, cliVersion, error }: MissingInput): Snapshot {
	const unread = (argv: string[]) => ({ argv, ok: false as const, error })
	return {
		snapshotVersion: SNAPSHOT_VERSION,
		params: {
			asOf: params.asOf,
			horizon: params.horizon,
			scenarios: [...params.scenarios],
			compare: params.compare,
			birthDate: params.birthDate,
			ages: [...params.ages],
			historyDates: [],
			allowances: params.allowances,
			chance:
				params.chance === null
					? null
					: {
							source: chanceSourceOf(params.chance),
							paths: params.chance.paths,
							seed: params.chance.seed,
						},
		},
		cliVersion,
		reads: {
			doctor: unread(["doctor", "--json"]),
			accounts: unread(["account", "list", "--json"]),
			balance: unread(["balance", "--json"]),
			netWorth: unread(["report", "networth", "--as-of", params.asOf, "--json"]),
			netWorthHistory: [],
			pnl: unread(["report", "pnl", "--json"]),
			transactions: unread(["tx", "list", "--json"]),
			baseline: unread(["baseline", "show", "--json"]),
			rates: unread(["baseline", "rates", "--json"]),
			scenarios: unread(["scenario", "list", "--json"]),
			documents: {},
			projections: {},
			monthly: {},
			fi: {},
			compare: null,
			chance: {},
			paths: {},
			allowances: {},
			taxNotes: {},
		},
	}
}
