import { describe, expect, it } from "bun:test"
import { isAppError } from "../errors"
import { lunchStore, totals, turnOnSync } from "./in-place-support"
import { must } from "./testing"
import type { Store, TxRow } from "./types"

/** A void written without sync: the reversal that makes a correction stand from before sync. */
function voidUnsynced(store: Store, id: string): TxRow {
	const outcome = must(store.voidTransaction(id, { date: "2026-03-02" }))
	if (outcome.status !== "voided") throw new Error(`expected voided, got ${outcome.status}`)
	return outcome.tx
}

describe("voidTransaction in a synced ledger deletes the row in place", () => {
	it("returns the same row at its next version, and writes no new row", () => {
		const { store, lunch } = lunchStore()
		const original = must(store.addTransaction(lunch)).tx
		turnOnSync(store.path)
		const outcome = must(store.voidTransaction(original.id, {}))
		if (outcome.status !== "deleted") throw new Error(`expected deleted, got ${outcome.status}`)
		expect(outcome.tx).toMatchObject({ id: original.id, version: 2 })
		expect(outcome.tx.deletedAt).not.toBeNull()
		expect(must(store.listTransactions({ sort: "id", includeDeleted: true }))).toHaveLength(1)
	})

	it("drops the transaction from balances and the live lists, and keeps its postings", () => {
		const { store, lunch } = lunchStore()
		const original = must(store.addTransaction(lunch)).tx
		turnOnSync(store.path)
		must(store.voidTransaction(original.id, {}))
		expect(totals(store)).toEqual(new Map())
		expect(must(store.listTransactions({ sort: "id" }))).toEqual([])
		expect(must(store.getTransaction(original.id))?.deletedAt).not.toBeNull()
		const postings = must(
			store.listPostings({ sort: "tx_id", filter: { id: original.id }, includeDeleted: true }),
		)
		expect(postings.map((posting) => posting.amount)).toEqual([12050, -12050])
	})

	it("reports a second void of the same transaction as not_found", () => {
		const { store, lunch } = lunchStore()
		const original = must(store.addTransaction(lunch)).tx
		turnOnSync(store.path)
		must(store.voidTransaction(original.id, {}))
		expect(must(store.voidTransaction(original.id, {}))).toEqual({ status: "not_found" })
	})

	it("checks a date it does not use, so a date outside the supported years is refused", () => {
		const { store, lunch } = lunchStore()
		const original = must(store.addTransaction(lunch)).tx
		turnOnSync(store.path)
		const bad = store.voidTransaction(original.id, { date: "2569-03-02" })
		if (!isAppError(bad)) throw new Error("expected INVALID_DATE")
		expect(bad.body).toMatchObject({ code: "INVALID_DATE", path: "date" })
		expect(must(store.getTransaction(original.id))?.deletedAt).toBeNull()
		expect(must(store.voidTransaction(original.id, { date: "2026-03-02" })).status).toBe("deleted")
	})

	it("refuses a transaction on an archived account and leaves the row as it was", () => {
		const { store, cash, lunch } = lunchStore()
		const original = must(store.addTransaction(lunch)).tx
		turnOnSync(store.path)
		must(store.closeAccount(cash))
		const outcome = store.voidTransaction(original.id, {})
		if (!isAppError(outcome)) throw new Error("expected account_archived")
		expect(outcome.body).toMatchObject({ code: "account_archived" })
		expect(must(store.getTransaction(original.id))).toMatchObject({ version: 1, deletedAt: null })
	})

	it("reports a correction that stood before sync, and deletes nothing", () => {
		const { store, lunch } = lunchStore()
		const original = must(store.addTransaction(lunch)).tx
		const reversal = voidUnsynced(store, original.id)
		turnOnSync(store.path)
		expect(must(store.voidTransaction(original.id, {}))).toMatchObject({
			status: "already_corrected",
			tx: { id: reversal.id },
		})
		expect(must(store.getTransaction(original.id))?.deletedAt).toBeNull()
	})

	it("reports the deletion under dryRun and writes nothing", () => {
		const { store, lunch } = lunchStore()
		const original = must(store.addTransaction(lunch)).tx
		turnOnSync(store.path)
		const dry = must(store.voidTransaction(original.id, {}, { dryRun: true }))
		expect(dry).toMatchObject({ status: "deleted", tx: { id: original.id } })
		expect(must(store.getTransaction(original.id))).toMatchObject({ version: 1, deletedAt: null })
	})
})

describe("voidTransaction without sync needs its reversal's date", () => {
	it("refuses a void without a date, with invalid_input at date, and writes nothing", () => {
		const { store, lunch } = lunchStore()
		const original = must(store.addTransaction(lunch)).tx
		const outcome = store.voidTransaction(original.id, {})
		if (!isAppError(outcome)) throw new Error("expected invalid_input")
		expect(outcome.body).toMatchObject({ code: "invalid_input", path: "date" })
		expect(must(store.listTransactions({ sort: "id" }))).toHaveLength(1)
	})
})
