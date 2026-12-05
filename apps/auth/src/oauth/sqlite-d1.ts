/**
 * A D1 binding over a real SQLite database, for unit tests that must run the SQL itself.
 *
 * `fake-d1.ts` picks behaviour by SQL prefix and filters rows itself, so it cannot fail on a
 * statement whose filter or column is wrong. This one runs every statement through `bun:sqlite`,
 * on the schema `migrations/` creates, so a wrong column name throws and a delete with no filter
 * really deletes every row. Only the D1 surface `src/oauth/` uses is implemented: `prepare`,
 * `bind`, `all`, `first`, `run` and `batch`.
 */
import { Database, type SQLQueryBindings } from "bun:sqlite"
import { readdirSync, readFileSync } from "node:fs"
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types"

const MIGRATIONS = new URL("../../migrations/", import.meta.url)

/** A fresh in-memory database with every committed migration applied in file order. */
export function migratedSqlite(): Database {
	const database = new Database(":memory:")
	// D1 enforces foreign keys, so the test database must too.
	database.exec("PRAGMA foreign_keys = ON")
	const files = readdirSync(MIGRATIONS, { encoding: "utf8" })
		.filter((file) => file.endsWith(".sql"))
		.sort()
	for (const file of files) database.exec(readFileSync(new URL(file, MIGRATIONS), "utf8"))
	return database
}

/** One prepared statement, plus the values the last `bind` call replaced. */
class BoundStatement {
	private readonly database: Database
	private readonly sql: string
	private readonly values: readonly unknown[]

	constructor(database: Database, sql: string, values: readonly unknown[] = []) {
		this.database = database
		this.sql = sql
		this.values = values
	}

	bind(...values: unknown[]): BoundStatement {
		return new BoundStatement(this.database, this.sql, values)
	}

	/** Runs the statement and returns its rows. A write runs too, and has none. */
	rows(): unknown[] {
		return this.database.prepare(this.sql).all(...(this.values as SQLQueryBindings[]))
	}

	async all<T>(): Promise<{ success: true; results: T[]; meta: { changes: number } }> {
		return { success: true, results: this.rows() as T[], meta: { changes: 0 } }
	}

	async first<T>(): Promise<T | null> {
		return (this.database.prepare(this.sql).get(...(this.values as SQLQueryBindings[])) ??
			null) as T | null
	}

	async run(): Promise<{ success: true; results: never[]; meta: { changes: number } }> {
		const { changes } = this.database.prepare(this.sql).run(...(this.values as SQLQueryBindings[]))
		return { success: true, results: [], meta: { changes } }
	}
}

/** The same database behind D1's methods, so production code takes it unchanged. */
export function sqliteD1(database: Database): D1Database {
	return {
		prepare: (sql: string) => new BoundStatement(database, sql),
		async batch(statements: D1PreparedStatement[]) {
			// D1 runs a batch as one transaction that rolls back on the first failure.
			const bound = statements as unknown as BoundStatement[]
			const run = database.transaction(() =>
				bound.map((statement) => ({ success: true, results: statement.rows(), meta: {} })),
			)
			return run()
		},
	} as unknown as D1Database
}
