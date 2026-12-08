import { Database } from "bun:sqlite"
import { expect } from "bun:test"
import { type AppError, isAppError } from "../errors"
import type { Clock, Store } from "../store"
import { ledgerHome, mustOpen, steppingClock } from "../store/testing"
import { importJsonl } from "./read"

const FIXTURES = new URL("./fixtures/", import.meta.url)

/** The committed golden export, written by hand from `fixtures/golden.sql`. */
export function goldenJsonl(): Promise<string> {
	return Bun.file(new URL("golden.jsonl", FIXTURES)).text()
}

/** The notes and the main mark the golden fixture's `base` carries (cli ADR-0071). */
export const GOLDEN_NOTES = "แผนหลัก: เกษียณอายุ 55 ปี"

/**
 * The golden export as a build before schema version 7 wrote it: the transaction tombstone
 * (cli ADR-0095) is the one column the golden gained since version 6, so each transaction line
 * drops it.
 */
export function withoutTxTombstones(text: string): string {
	return text.replace(/({"record":"tx"[^\n]*?),"deletedAt":null}/g, "$1}")
}

/** The golden export as a schema 4 build wrote it: the same rows, none with notes or a main mark. */
export async function goldenWithoutNotes(): Promise<string> {
	return edit(
		await goldenJsonl(),
		`,"notes":${JSON.stringify(GOLDEN_NOTES)},"main":true,`,
		',"notes":null,"main":false,',
	)
}

/**
 * A fresh store holding the golden fixture database. The rows are literal SQL, so the database
 * is the same on every run and owes nothing to the reader under test.
 */
export async function goldenStore(clock: Clock = steppingClock()): Promise<Store> {
	const store = mustOpen(ledgerHome(), clock)
	await applyGolden(store)
	return store
}

/**
 * A fresh data directory holding the golden fixture database, with the store closed so the CLI
 * opens it itself. `capture()` then sees the same bytes on every run.
 */
export async function goldenHome(): Promise<string> {
	const home = ledgerHome()
	const store = mustOpen(home)
	await applyGolden(store)
	store.close()
	return home
}

async function applyGolden(store: Store): Promise<void> {
	// `goldenStore` keeps its connection open for the caller; the home is written through a second one.
	const db = new Database(store.path)
	db.run(await Bun.file(new URL("golden.sql", FIXTURES)).text())
	db.close()
}

const TABLES = {
	entity: "id",
	account: "id",
	tx: "id",
	posting: "tx_id, ordinal",
	scenario: "id",
} as const

/** Every table's `SELECT *`, read through a separate connection, keyed by table. */
export function tableDump(store: Store): Record<string, unknown[]> {
	const db = new Database(store.path, { readonly: true })
	const dump = Object.fromEntries(
		Object.entries(TABLES).map(([table, key]) => [
			table,
			db.query(`SELECT * FROM ${table} ORDER BY ${key}`).all(),
		]),
	)
	db.close()
	return dump
}

/** Imports into a fresh store and asserts the refusal left every table as it was. */
export function refused(text: string, store: Store = mustOpen(ledgerHome())): AppError["body"] {
	const before = tableDump(store)
	const outcome = importJsonl(text, store)
	if (!isAppError(outcome)) throw new Error("the import was accepted")
	expect(tableDump(store)).toEqual(before)
	return outcome.body
}

/** `text` with the first `from` replaced by `to`; fails when the fixture lacks `from`. */
export function edit(text: string, from: string, to: string): string {
	if (!text.includes(from)) throw new Error(`the fixture does not contain ${from}`)
	return text.replace(from, to)
}
