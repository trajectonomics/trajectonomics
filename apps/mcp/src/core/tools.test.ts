import { describe, expect, test } from "bun:test"
import {
	type FieldValue,
	formatClock,
	type JsonValue,
	type RecordState,
} from "@trajectonomics/sync-core"
import { freshSpace, type SpaceState } from "../sync/store"
import { dispatchTool } from "./tools"

const CLOCK = formatClock({ ms: 1, counter: 0, device: "0123456789abcdef" })

function record(
	type: string,
	id: string,
	values: Readonly<Record<string, JsonValue>>,
): RecordState {
	const fields: Record<string, FieldValue> = {}
	for (const [name, value] of Object.entries(values)) fields[name] = [value, CLOCK]
	return { type, id, fields }
}

function account(id: string, values: Readonly<Record<string, JsonValue>>): RecordState {
	return record("ledger.account", id, {
		currency: "THB",
		archived: false,
		deleted: false,
		...values,
	})
}

function transaction(
	id: string,
	date: string,
	memo: string,
	legs: readonly JsonValue[],
	deleted = false,
): RecordState {
	return record("ledger.transaction", id, {
		date,
		time: "12:00",
		memo,
		payee: memo,
		legs: legs as JsonValue,
		deleted,
	})
}

const leg = (accountId: string, amount: string, role: string): JsonValue =>
	({ account: accountId, amount, currency: "THB", "openjot.role": role }) as JsonValue

function fixture(): SpaceState {
	const records = [
		account("wallet-1", { name: "Kasikorn", type: "asset", kind: "bank" }),
		account("pocket-1", { name: "Cash pocket", type: "asset", parent: "wallet-1" }),
		account("card-1", { name: "Card", type: "liability", kind: "card" }),
		account("cat-food", { name: "Food", type: "expense" }),
		account("cat-salary", { name: "Salary", type: "income" }),
		transaction("tx-salary", "2026-12-01", "Salary", [
			leg("wallet-1", "5000.00", "wallet"),
			leg("cat-salary", "-5000.00", "main"),
		]),
		transaction("tx-groceries", "2026-12-02", "Groceries", [
			leg("wallet-1", "-150.00", "wallet"),
			leg("cat-food", "150.00", "main"),
		]),
		transaction("tx-noodles", "2026-11-15", "Noodles", [
			leg("pocket-1", "-50.00", "wallet"),
			leg("cat-food", "50.00", "main"),
		]),
		transaction(
			"tx-deleted",
			"2026-12-03",
			"Groceries again",
			[leg("wallet-1", "-999.00", "wallet"), leg("cat-food", "999.00", "main")],
			true,
		),
	]
	return { ...freshSpace("a".repeat(32)), records }
}

const balancesOf = (value: unknown): Record<string, { balance: string }> => {
	const rows = (value as { balances: { accountId: string; balance: string }[] }).balances
	return Object.fromEntries(rows.map((row) => [row.accountId, row]))
}

describe("wallet_balances", () => {
	test("nets every leg per wallet, pockets rolled into their parent, tombstones ignored", () => {
		const result = balancesOf(dispatchTool("wallet_balances", {}, [fixture()]))
		expect(result["wallet-1"]?.balance).toBe("4800.00")
		expect(result["card-1"]?.balance).toBe("0.00")
		expect(result["pocket-1"]).toBeUndefined()
	})
})

describe("spending_by_category", () => {
	test("totals expense and income legs, one month at a time", () => {
		const december = dispatchTool("spending_by_category", { month: "2026-12" }, [fixture()]) as {
			categories: { name: string; total: string; type: string }[]
		}
		expect(december.categories).toContainEqual(
			expect.objectContaining({ name: "Food", total: "150.00", type: "expense" }),
		)
		expect(december.categories).toContainEqual(
			expect.objectContaining({ name: "Salary", total: "5000.00", type: "income" }),
		)
		const all = dispatchTool("spending_by_category", {}, [fixture()]) as {
			categories: { name: string; total: string }[]
		}
		expect(all.categories.find((row) => row.name === "Food")?.total).toBe("200.00")
	})
})

describe("monthly_totals", () => {
	test("rolls income, expenses and net per month", () => {
		const result = dispatchTool("monthly_totals", {}, [fixture()]) as {
			months: { month: string; currency: string; income: string; expenses: string; net: string }[]
		}
		expect(result.months).toEqual([
			{ month: "2026-11", currency: "THB", income: "0.00", expenses: "50.00", net: "-50.00" },
			{ month: "2026-12", currency: "THB", income: "5000.00", expenses: "150.00", net: "4850.00" },
		])
	})
})

describe("search_transactions and get_transaction", () => {
	test("finds by memo word and resolves names", () => {
		const found = dispatchTool("search_transactions", { query: "nood" }, [fixture()]) as {
			transactions: { id: string; amount: string; wallet: string; categories: string[] }[]
			total: number
		}
		expect(found.total).toBe(1)
		expect(found.transactions[0]).toMatchObject({
			id: "tx-noodles",
			amount: "50.00",
			wallet: "Kasikorn",
			categories: ["Food"],
		})
	})

	test("a month filter narrows the search", () => {
		const found = dispatchTool("search_transactions", { month: "2026-12" }, [fixture()]) as {
			total: number
		}
		expect(found.total).toBe(2)
	})

	test("get_transaction resolves every leg account", () => {
		const tx = dispatchTool("get_transaction", { id: "tx-groceries" }, [fixture()]) as {
			legs: { name: string; amount: string }[]
		}
		expect(tx.legs).toEqual([
			expect.objectContaining({ name: "Kasikorn", amount: "-150.00" }),
			expect.objectContaining({ name: "Food", amount: "150.00" }),
		])
	})
})
