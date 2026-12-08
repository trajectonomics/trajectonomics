import { describe, expect, it } from "bun:test"
import { isAppError } from "../errors"
import { lunchStore, totals, turnOnSync } from "./in-place-support"
import { ledgerHome, must, mustOpen } from "./testing"
import type { NewTransaction } from "./types"

/** A Cash-to-Food replacement of `amount` minor units, dated `date`. */
function replacement(cash: string, food: string, amount: number, date: string): NewTransaction {
	return {
		date,
		postings: [
			{ accountId: food, amount, currency: "THB" },
			{ accountId: cash, amount: -amount, currency: "THB" },
		],
	}
}

describe("amendTransaction in a synced ledger rewrites the row in place", () => {
	it("keeps the id and created_at, takes the new version, date and postings, and adds no row", () => {
		const { store, cash, food, lunch } = lunchStore()
		const original = must(store.addTransaction(lunch)).tx
		turnOnSync(store.path)
		const outcome = must(
			store.amendTransaction(original.id, {
				replacement: replacement(cash, food, 10000, "2026-03-02"),
			}),
		)
		if (outcome.status !== "amended_in_place")
			throw new Error(`expected amended_in_place, got ${outcome.status}`)
		expect(outcome.tx).toMatchObject({
			id: original.id,
			date: "2026-03-02",
			version: 2,
			createdAt: original.createdAt,
		})
		expect(outcome.postings.map((posting) => posting.amount)).toEqual([10000, -10000])
		expect(must(store.listTransactions({ sort: "id", includeDeleted: true }))).toHaveLength(1)
		expect(must(store.listPostings({ sort: "tx_id" }))).toHaveLength(2)
	})

	it("makes the balances reflect the new postings", () => {
		const { store, cash, food, lunch } = lunchStore()
		const original = must(store.addTransaction(lunch)).tx
		turnOnSync(store.path)
		must(
			store.amendTransaction(original.id, {
				replacement: replacement(cash, food, 10000, "2026-03-02"),
			}),
		)
		expect(totals(store)).toEqual(
			new Map([
				[food, 10000],
				[cash, -10000],
			]),
		)
	})

	it("takes the replacement's memo and reference", () => {
		const { store, cash, food, lunch } = lunchStore()
		const original = must(store.addTransaction(lunch)).tx
		turnOnSync(store.path)
		const next = {
			...replacement(cash, food, 10000, "2026-03-02"),
			memo: "corrected",
			externalRef: "bank-9",
		}
		const outcome = must(store.amendTransaction(original.id, { replacement: next }))
		expect(outcome).toMatchObject({
			status: "amended_in_place",
			tx: { memo: "corrected", externalRef: "bank-9" },
		})
	})

	it("keeps the original's memo and reference when the amend names none", () => {
		const { store, cash, food, lunch } = lunchStore()
		const tagged = { ...lunch, memo: "lunch", externalRef: "bank-1" }
		const original = must(store.addTransaction(tagged)).tx
		turnOnSync(store.path)
		const outcome = must(
			store.amendTransaction(original.id, {
				replacement: replacement(cash, food, 10000, "2026-03-02"),
			}),
		)
		expect(outcome).toMatchObject({
			status: "amended_in_place",
			tx: { memo: "lunch", externalRef: "bank-1" },
		})
		const again = store.addTransaction(tagged)
		expect(isAppError(again) ? again.body.code : again.status).toBe("external_ref_conflict")
	})

	it("refuses to rewrite a reversal, which a void undoes instead", () => {
		const { store, cash, food, lunch } = lunchStore()
		const original = must(store.addTransaction(lunch)).tx
		const voided = must(store.voidTransaction(original.id, { date: "2026-03-02" }))
		if (voided.status !== "voided") throw new Error(`expected voided, got ${voided.status}`)
		turnOnSync(store.path)
		const outcome = store.amendTransaction(voided.tx.id, {
			replacement: replacement(cash, food, 10000, "2026-03-03"),
		})
		if (!isAppError(outcome)) throw new Error("expected invalid_input")
		expect(outcome.body).toMatchObject({ code: "invalid_input", path: "id" })
		expect(must(store.getTransaction(voided.tx.id))).toMatchObject({ version: 1 })
	})

	it("refuses a reference another transaction holds, and keeps the row's own", () => {
		const { store, cash, food, lunch } = lunchStore()
		const first = must(store.addTransaction({ ...lunch, externalRef: "bank-1" })).tx
		const second = must(
			store.addTransaction({ ...lunch, date: "2026-03-05", externalRef: "bank-2" }),
		).tx
		turnOnSync(store.path)
		const taken = { ...replacement(cash, food, 10000, "2026-03-02"), externalRef: "bank-1" }
		const clash = store.amendTransaction(second.id, { replacement: taken })
		if (!isAppError(clash)) throw new Error("expected external_ref_conflict")
		expect(clash.body).toMatchObject({ code: "external_ref_conflict", details: { txId: first.id } })
		const own = must(store.amendTransaction(first.id, { replacement: taken }))
		expect(own.status).toBe("amended_in_place")
	})

	it("refuses an amend that leaves a later Balance unreadable, and keeps the row as it was (ADR-0078)", () => {
		const store = mustOpen(ledgerHome())
		const open = (name: string, type: "asset" | "equity") =>
			must(store.createAccount({ name, type, currency: "THB" })).account.id
		const home = open("Home", "asset")
		const equity = open("Equity", "equity")
		const pair = (amount: number, date: string): NewTransaction => ({
			date,
			postings: [
				{ accountId: home, amount, currency: "THB" },
				{ accountId: equity, amount: -amount, currency: "THB" },
			],
		})
		const small = must(store.addTransaction(pair(100, "2026-01-05"))).tx
		must(store.addTransaction(pair(9007199254740800, "2026-01-06")))
		turnOnSync(store.path)
		const outcome = store.amendTransaction(small.id, { replacement: pair(200, "2026-01-05") })
		if (!isAppError(outcome)) throw new Error("expected AMOUNT_OVERFLOW")
		expect(outcome.body).toMatchObject({ code: "AMOUNT_OVERFLOW", path: "postings.0.amount" })
		expect(must(store.getTransaction(small.id))).toMatchObject({ version: 1, date: "2026-01-05" })
		const postings = must(store.listPostings({ sort: "tx_id", filter: { id: small.id } }))
		expect(postings.map((posting) => posting.amount)).toEqual([100, -100])
	})

	it("refuses a replacement that posts to an archived account", () => {
		const { store, cash, food, lunch } = lunchStore()
		const original = must(store.addTransaction(lunch)).tx
		turnOnSync(store.path)
		must(store.closeAccount(cash))
		const outcome = store.amendTransaction(original.id, {
			replacement: replacement(cash, food, 10000, "2026-03-02"),
		})
		if (!isAppError(outcome)) throw new Error("expected account_archived")
		expect(outcome.body).toMatchObject({ code: "account_archived" })
		expect(must(store.getTransaction(original.id))).toMatchObject({
			version: 1,
			date: "2026-03-01",
		})
	})

	it("reports the rewrite under dryRun and writes nothing", () => {
		const { store, cash, food, lunch } = lunchStore()
		const original = must(store.addTransaction(lunch)).tx
		turnOnSync(store.path)
		const dry = must(
			store.amendTransaction(
				original.id,
				{ replacement: replacement(cash, food, 10000, "2026-03-02") },
				{ dryRun: true },
			),
		)
		expect(dry).toMatchObject({ status: "amended_in_place", tx: { id: original.id } })
		expect(must(store.getTransaction(original.id))).toMatchObject({
			version: 1,
			date: "2026-03-01",
		})
	})
})
