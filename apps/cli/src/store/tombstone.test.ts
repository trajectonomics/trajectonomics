import { Database } from "bun:sqlite"
import { describe, expect, it } from "bun:test"
import { type AppError, isAppError } from "../errors"
import { ledgerHome, must, mustOpen } from "./testing"
import type { NewTransaction, Store } from "./types"

const TOMBSTONED_AT = "2026-02-01T00:00:00.000Z"
const MISSING = "0194b000-0000-7000-8000-000000000000"

function transfer(date: string, debit: string, credit: string, amount: number): NewTransaction {
	return {
		date,
		postings: [
			{ accountId: debit, amount, currency: "THB" },
			{ accountId: credit, amount: -amount, currency: "THB" },
		],
	}
}

/** A ledger with one transaction, tombstoned the way a synced device leaves one (cli ADR-0095 §7). */
function tombstoned(): { store: Store; cash: string; food: string; id: string } {
	const store = mustOpen(ledgerHome())
	const open = (name: string, type: "asset" | "expense") =>
		must(store.createAccount({ name, type, currency: "THB" })).account.id
	const cash = open("Cash", "asset")
	const food = open("Food", "expense")
	const id = must(store.addTransaction(transfer("2026-01-10", food, cash, 12050))).tx.id
	const db = new Database(store.path)
	db.run("UPDATE tx SET deleted_at = ?1 WHERE id = ?2", [TOMBSTONED_AT, id])
	db.close()
	return { store, cash, food, id }
}

/** Every transaction and posting the store holds, tombstones included. */
function rowsOf(store: Store): unknown {
	return {
		transactions: must(store.listTransactions({ sort: "id", includeDeleted: true })),
		postings: must(store.listPostings({ sort: "tx_id", includeDeleted: true })),
	}
}

function refusal(outcome: unknown): AppError {
	if (!isAppError(outcome)) throw new Error("expected a refusal")
	return outcome
}

describe("a tombstoned transaction is not found (cli ADR-0095 §7)", () => {
	it("is not found to void or amend, and neither writes anything", () => {
		const { store, cash, food, id } = tombstoned()
		const before = rowsOf(store)
		expect(must(store.voidTransaction(id, { date: "2026-02-02" }))).toEqual({
			status: "not_found",
		})
		const replacement = transfer("2026-02-03", food, cash, 10000)
		expect(must(store.amendTransaction(id, { replacement }))).toEqual({ status: "not_found" })
		expect(rowsOf(store)).toEqual(before)
	})

	it("is still read by id with its tombstone, and is left out of the live listing", () => {
		const { store, id } = tombstoned()
		const shown = must(store.getTransaction(id))
		expect(shown?.id).toBe(id)
		expect(shown?.deletedAt).not.toBeNull()
		expect(must(store.listTransactions({ sort: "id" })).map((tx) => tx.id)).not.toContain(id)
		const all = must(store.listTransactions({ sort: "id", includeDeleted: true }))
		expect(all.map((tx) => tx.id)).toContain(id)
	})

	it("refuses a new link to it exactly as it refuses a link to an id that does not exist", () => {
		const { store, cash, food, id } = tombstoned()
		const link = (linkedTo: string) =>
			store.addTransaction({
				...transfer("2026-02-04", food, cash, 500),
				linkedTo,
				correctionKind: "reversal",
			})
		const toTombstone = refusal(link(id))
		const toMissing = refusal(link(MISSING))
		expect(toTombstone.body.code).toBe("invalid_input")
		expect(toTombstone.body.path).toBe("linkedTo")
		expect(toTombstone.body.code).toBe(toMissing.body.code)
		expect(toTombstone.body.path).toBe(toMissing.body.path)
		expect(toTombstone.body.message.replace(id, "<id>")).toBe(
			toMissing.body.message.replace(MISSING, "<id>"),
		)
		const live = must(store.addTransaction(transfer("2026-01-11", food, cash, 300))).tx.id
		expect(isAppError(link(live))).toBe(false)
	})
})
