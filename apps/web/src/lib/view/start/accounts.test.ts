import { describe, expect, test } from "bun:test"
import type { NetWorth, Snapshot } from "../../contract"
import { accountsView } from "./accounts"
import { emptyLedger, failedRead } from "./fixtures.test-support"
import { account, BLANK_NET_WORTH, withLedger } from "./ledger-fixtures.test-support"

/** A Snapshot of the given accounts and net worth rows, with no plans. */
function ledger(accounts: ReturnType<typeof account>[], netWorth: NetWorth): Snapshot {
	return withLedger(emptyLedger(), accounts, [], netWorth)
}

const ROWS: NetWorth["rows"] = [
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
]

const TWO: NetWorth = {
	...BLANK_NET_WORTH,
	rows: ROWS,
	totals: [{ currency: "THB", amount: "238000.00" }],
}

describe("the Accounts view", () => {
	test("is empty on an empty ledger", () => {
		expect(accountsView(emptyLedger())).toEqual({
			rows: [],
			total: null,
			names: [],
			accountsFailure: null,
			netWorthFailure: null,
		})
	})

	test("lists open assets then debts, with the CLI's amounts and total", () => {
		const snapshot = ledger(
			[account("a-savings", "Savings", "asset"), account("a-card", "Card", "liability")],
			TWO,
		)
		const view = accountsView(snapshot)
		expect(view.rows).toEqual([
			{ id: "a-savings", name: "Savings", type: "asset", amount: "250000.00", currency: "THB" },
			{ id: "a-card", name: "Card", type: "liability", amount: "-12000.00", currency: "THB" },
		])
		expect(view.total).toEqual({ currency: "THB", amount: "238000.00" })
		expect(view.rows.some((row) => row.name === "Opening balances")).toBe(false)
	})

	test("leaves equity out of the rows but keeps its name", () => {
		const snapshot = ledger(
			[
				account("a-savings", "Savings", "asset"),
				{ ...account("a-opening", "Opening balances", "equity") },
			],
			TWO,
		)
		const view = accountsView(snapshot)
		expect(view.rows.map((row) => row.id)).toEqual(["a-savings"])
		expect(view.names).toEqual([
			{ name: "Savings", archived: false },
			{ name: "Opening balances", archived: false },
		])
	})

	test("hides a closed account but keeps its name, and gives no amount without a row", () => {
		const snapshot = ledger(
			[
				{ ...account("a-old", "Old", "asset"), archivedAt: "2026-01-01" },
				account("a-new", "New", "asset"),
			],
			BLANK_NET_WORTH,
		)
		const view = accountsView(snapshot)
		expect(view.rows).toEqual([
			{ id: "a-new", name: "New", type: "asset", amount: null, currency: "THB" },
		])
		expect(view.names).toContainEqual({ name: "Old", archived: true })
	})

	test("shows no total when there are no rows", () => {
		expect(accountsView(ledger([], TWO)).total).toBeNull()
	})

	test("keeps the accounts read's failure and drops its rows and names", () => {
		const view = accountsView(failedRead("accounts"))
		expect(view.accountsFailure?.ok).toBe(false)
		expect(view.rows).toEqual([])
		expect(view.names).toEqual([])
	})

	test("keeps the net worth read's failure and its own rows without amounts", () => {
		const failed = failedRead("netWorth")
		const snapshot = ledger([account("a-savings", "Savings", "asset")], BLANK_NET_WORTH)
		const view = accountsView({
			...snapshot,
			reads: { ...snapshot.reads, netWorth: failed.reads.netWorth },
		})
		expect(view.netWorthFailure?.ok).toBe(false)
		expect(view.total).toBeNull()
		expect(view.accountsFailure).toBeNull()
		expect(view.rows).toEqual([
			{ id: "a-savings", name: "Savings", type: "asset", amount: null, currency: "THB" },
		])
		expect(accountsView(failed).rows).toEqual([])
	})

	test("shows the CLI's totals error when the total left the safe range", () => {
		const totalsError = { code: "AMOUNT_OVERFLOW", exitCode: 1, message: "Too large." }
		const snapshot = ledger([account("a-savings", "Savings", "asset")], {
			...TWO,
			totals: null,
			totalsError,
		})
		const view = accountsView(snapshot)
		expect(view.netWorthFailure).toEqual({
			argv: ["report", "networth", "--json"],
			ok: false,
			error: totalsError,
		})
		expect(view.total).toBeNull()
	})

	test("states its own sentence when no totals error came with a null total", () => {
		const snapshot = ledger([account("a-savings", "Savings", "asset")], { ...TWO, totals: null })
		const failure = accountsView(snapshot).netWorthFailure
		if (failure === null || failure.ok) throw new Error("no failure")
		expect(failure.error.message).toBe("Net worth is too large to total.")
	})
})
