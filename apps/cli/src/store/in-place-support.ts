import { Database } from "bun:sqlite"
import { ledgerHome, must, mustOpen } from "./testing"
import type { NewTransaction, Store } from "./types"

/**
 * Turns sync on for the ledger in `dbPath`, the way a synced ledger has it: its `sync_state` row
 * exists (cli ADR-0095 §7). Its `meta` is not read by the in-place writes, so `{}` is enough.
 */
export function turnOnSync(dbPath: string): void {
	const db = new Database(dbPath)
	try {
		db.run("INSERT INTO sync_state (id, space_id, meta) VALUES (1, 'test', '{}')")
	} finally {
		db.close()
	}
}

/** A ledger with Cash and Food, and a 120.50 lunch on 2026-03-01 that nothing has changed yet. */
export function lunchStore(): { store: Store; cash: string; food: string; lunch: NewTransaction } {
	const store = mustOpen(ledgerHome())
	const open = (name: string, type: "asset" | "expense") =>
		must(store.createAccount({ name, type, currency: "THB" })).account.id
	const cash = open("Cash", "asset")
	const food = open("Food", "expense")
	const lunch: NewTransaction = {
		date: "2026-03-01",
		postings: [
			{ accountId: food, amount: 12050, currency: "THB" },
			{ accountId: cash, amount: -12050, currency: "THB" },
		],
	}
	return { store, cash, food, lunch }
}

/** The net amount each account holds across the live postings, keyed by account id. */
export function totals(store: Store): Map<string, number> {
	const sums = new Map<string, number>()
	for (const posting of must(store.listPostings({ sort: "tx_id" }))) {
		sums.set(posting.accountId, (sums.get(posting.accountId) ?? 0) + posting.amount)
	}
	return sums
}
