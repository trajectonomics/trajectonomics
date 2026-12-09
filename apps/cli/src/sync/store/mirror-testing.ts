import { Database } from "bun:sqlite"
import type { RecordState } from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { exportJsonl } from "../../interchange/write"
import { ledgerHome, must, mustOpen, steppingClock } from "../../store/testing"
import type { NewTransaction, Store } from "../../store/types"
import { type ApplyResult, applyRecords } from "./apply"
import { syncContext } from "./context"
import { statesOf } from "./testing"

/** The space the mirror's records are applied from: a mirror holds no sync rows, so any id will do. */
const MIRROR_SPACE = "mirror-space"

/** The ids of the rows `builtLedger` writes, by the role each plays in the tests. */
export type BuiltIds = {
	assets: string
	cash: string
	food: string
	salary: string
	old: string
	plain: string
	lunch: string
}

/**
 * A ledger made through the Store's own API, so every row is one a person could have written: a
 * parent with a child, an account archived with no postings, an account closed after it was posted
 * to (whose history must still apply on another device), a plain transaction, a void with its
 * reversal, and an amendment with its reversal and replacement (cli ADR-0095 §4).
 */
export function builtLedger(): { store: Store; home: string; ids: BuiltIds } {
	const home = ledgerHome()
	const store = mustOpen(home, steppingClock())
	const open = (name: string, type: "asset" | "expense" | "income", parent: string | null = null) =>
		must(
			store.createAccount({
				name,
				type,
				currency: "THB",
				...(parent === null ? {} : { parentId: parent }),
			}),
		).account.id
	const transfer = (
		date: string,
		debit: string,
		credit: string,
		amount: number,
	): NewTransaction => ({
		date,
		postings: [
			{ accountId: debit, amount, currency: "THB" },
			{ accountId: credit, amount: -amount, currency: "THB" },
		],
	})
	const assets = open("Assets", "asset")
	const cash = open("Cash", "asset", assets)
	const food = open("Food", "expense")
	const salary = open("Salary", "income")
	const old = open("Old wallet", "expense")
	const snacks = open("Snacks", "expense")
	const plain = must(store.addTransaction(transfer("2026-01-05", cash, salary, 5000000))).tx.id
	const lunch = must(store.addTransaction(transfer("2026-01-10", food, cash, 12050))).tx.id
	must(store.voidTransaction(lunch, { date: "2026-01-12" }))
	must(store.addTransaction(transfer("2026-01-15", snacks, cash, 2000)))
	must(store.closeAccount(snacks))
	const original = must(store.addTransaction(transfer("2026-01-20", food, cash, 30000))).tx.id
	must(store.amendTransaction(original, { replacement: transfer("2026-01-21", food, cash, 35000) }))
	must(store.closeAccount(old))
	return { store, home, ids: { assets, cash, food, salary, old, plain, lunch } }
}

/** A fresh ledger the built ledger's records were applied to, with the export both must match. */
export type Mirror = {
	store: Store
	db: Database
	records: RecordState[]
	result: ApplyResult
	source: string
	ids: BuiltIds
}

/** The built ledger as records, applied to an empty ledger; `source` is the built ledger's export. */
export function mirrorOfBuilt(): Mirror {
	const built = builtLedger()
	const source = must(exportJsonl(built.store))
	const reader = new Database(built.store.path, { readonly: true })
	const records = statesOf(reader)
	reader.close()
	built.store.close()
	const store = mustOpen(ledgerHome(), steppingClock())
	const db = new Database(store.path)
	const result = applyRecords(syncContext(db, steppingClock()), MIRROR_SPACE, records)
	if (isAppError(result)) throw new Error(JSON.stringify(result.body))
	return { store, db, records, result, source, ids: built.ids }
}

/** One batch applied to a mirror's ledger; a refusal of the batch as a whole fails the test. */
export function applyBatch(mirror: Mirror, records: readonly RecordState[]): ApplyResult {
	const result = applyRecords(syncContext(mirror.db, steppingClock()), MIRROR_SPACE, records)
	if (isAppError(result)) throw new Error(JSON.stringify(result.body))
	return result
}
