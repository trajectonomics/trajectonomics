import { describe, expect, test } from "bun:test"
import { snapshot } from "./snapshot"

/** A failed Read: the leaf's argv and the CLI's error envelope, which every Read slot accepts. */
function failed(argv: string[]) {
	return { argv, ok: false as const, error: { code: "not_found", exitCode: 4, message: "none" } }
}

/** Every Read a Snapshot must hold, as failures: the shape matters here, not the figures. */
const READS = {
	doctor: failed(["doctor"]),
	accounts: failed(["account", "list"]),
	balance: failed(["balance"]),
	netWorth: failed(["report", "networth"]),
	netWorthHistory: [],
	pnl: failed(["report", "pnl"]),
	transactions: failed(["tx", "list"]),
	baseline: failed(["baseline", "show"]),
	scenarios: failed(["scenario", "list"]),
	projections: { base: failed(["projection", "run"]) },
	fi: {},
	compare: null,
}

/** A Snapshot of the version, with the parameters and Reads given. */
const document = { snapshotVersion: 1, cliVersion: "0.0.0" }

const PARAMS = {
	asOf: "2026-10-31",
	horizon: "2053-12-31",
	scenarios: ["base"],
	compare: null,
	birthDate: null,
	ages: [],
	historyDates: ["2026-10-31"],
}

/** A no-ledger Snapshot: the accounts read holds ledger_missing as data, and no other read ran. */
const NO_LEDGER_READS = {
	doctor: {
		argv: ["doctor", "--json"],
		ok: false as const,
		error: { code: "ledger_missing", exitCode: 4, message: "No ledger." },
	},
	accounts: {
		argv: ["account", "list", "--json"],
		ok: false as const,
		error: {
			code: "ledger_missing",
			exitCode: 4,
			message: "No ledger.",
			details: { database: "/tmp/traj-home/traj.db" },
		},
	},
	balance: {
		argv: ["balance", "--json"],
		ok: false as const,
		error: { code: "ledger_missing", exitCode: 4, message: "No ledger." },
	},
	netWorth: {
		argv: ["report", "networth", "--json"],
		ok: false as const,
		error: { code: "ledger_missing", exitCode: 4, message: "No ledger." },
	},
	netWorthHistory: [],
	pnl: {
		argv: ["report", "pnl", "--json"],
		ok: false as const,
		error: { code: "ledger_missing", exitCode: 4, message: "No ledger." },
	},
	transactions: {
		argv: ["tx", "list", "--json"],
		ok: false as const,
		error: { code: "ledger_missing", exitCode: 4, message: "No ledger." },
	},
	baseline: {
		argv: ["baseline", "show", "--json"],
		ok: false as const,
		error: { code: "ledger_missing", exitCode: 4, message: "No ledger." },
	},
	scenarios: {
		argv: ["scenario", "list", "--json"],
		ok: false as const,
		error: { code: "ledger_missing", exitCode: 4, message: "No ledger." },
	},
	projections: {},
	fi: {},
	compare: null,
}

describe("a no-ledger Snapshot", () => {
	test("parses with the accounts read holding ledger_missing as data", () => {
		const parsed = snapshot.parse({ ...document, params: PARAMS, reads: NO_LEDGER_READS })
		expect(parsed.reads.accounts.ok).toBe(false)
		if (!parsed.reads.accounts.ok) {
			expect(parsed.reads.accounts.error.code).toBe("ledger_missing")
			expect(parsed.reads.accounts.error.details).toEqual({ database: "/tmp/traj-home/traj.db" })
		}
	})
})

describe("the Snapshot's monthly reads (web ADR 0033)", () => {
	test("a Snapshot made before the monthly read decodes, and reads as no monthly row", () => {
		const parsed = snapshot.parse({ ...document, params: PARAMS, reads: READS })
		expect(parsed.reads.monthly).toEqual({})
	})

	test("a monthly read decodes under the projection run contract, and its refusal too", () => {
		const monthly = {
			base: failed(["projection", "run", "--scenario=base", "--monthly", "--json"]),
		}
		const parsed = snapshot.parse({ ...document, params: PARAMS, reads: { ...READS, monthly } })
		expect(parsed.reads.monthly["base"]?.argv).toContain("--monthly")
	})
})
