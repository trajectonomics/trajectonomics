import { Database } from "bun:sqlite"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import type { BillingDb, BillingStatement } from "./db"

/** The migration every D1 test runs, so the SQL under test is the shipped SQL. */
export const MIGRATION = join(import.meta.dir, "..", "..", "..", "migrations", "0001_billing.sql")

/**
 * A D1 stand-in over `bun:sqlite`: the same `prepare().bind().all()/run()` and `batch()` the billing code uses, with
 * the batch applied in one transaction, as D1 does. `sql` is the database, for a test to read back.
 */
export function fakeBillingDb(): { db: BillingDb; sql: Database } {
	const sql = new Database(":memory:")
	sql.exec(readFileSync(MIGRATION, "utf8"))
	const parts = new WeakMap<BillingStatement, { query: string; values: unknown[] }>()
	const make = (query: string, values: unknown[]): BillingStatement => {
		const statement: BillingStatement = {
			bind: (...more) => make(query, [...values, ...more]),
			all: async <T>() => ({ results: sql.query(query).all(...(values as never[])) as T[] }),
			run: async () => sql.query(query).run(...(values as never[])),
		}
		parts.set(statement, { query, values })
		return statement
	}
	const db: BillingDb = {
		prepare: (query) => make(query, []),
		batch: async (statements) => {
			sql.transaction(() => {
				for (const statement of statements) {
					const part = parts.get(statement)
					if (part === undefined) throw new Error("a batch takes statements from this database")
					sql.query(part.query).run(...(part.values as never[]))
				}
			})()
			return statements.map(() => ({ success: true }))
		},
	}
	return { db, sql }
}
