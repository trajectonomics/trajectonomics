import type { SqlDb, SqlValue } from "../sql/db"
import { MIGRATIONS } from "../sql/schema"

export type DurableSqlValue = ArrayBuffer | string | number | null

/** The part of a Durable Object's `ctx.storage.sql` the relay uses. */
export interface DurableSql {
	exec(query: string, ...bindings: unknown[]): { toArray(): Record<string, DurableSqlValue>[] }
}

/** The SQL the stores run on a Durable Object: BLOB columns come back as `Uint8Array`s, and params pass through. */
export function durableSqlDb(sql: DurableSql): SqlDb {
	const rowsOf = <T>(query: string, params: readonly SqlValue[] = []): T[] =>
		sql
			.exec(query, ...params)
			.toArray()
			.map((row) => fromDurableRow(row) as T)
	return {
		get: <T>(query: string, params?: readonly SqlValue[]) => rowsOf<T>(query, params)[0],
		all: <T>(query: string, params?: readonly SqlValue[]) => rowsOf<T>(query, params),
		run: (query: string, params?: readonly SqlValue[]) => {
			sql.exec(query, ...(params ?? [])).toArray()
		},
	}
}

function fromDurableRow(row: Record<string, DurableSqlValue>): Record<string, unknown> {
	return Object.fromEntries(
		Object.entries(row).map(([column, value]) => [
			column,
			value instanceof ArrayBuffer ? new Uint8Array(value) : value,
		]),
	)
}

const VERSION_TABLE = "CREATE TABLE IF NOT EXISTS relay_schema (version INTEGER NOT NULL)"

/**
 * Migrates a Durable Object's database. A Durable Object refuses `PRAGMA user_version` and `BEGIN`, so the
 * version lives in `relay_schema`, and each step runs with its version write inside `transaction`.
 */
export function migrateDurable(sql: DurableSql, transaction: <T>(fn: () => T) => T): void {
	sql.exec(VERSION_TABLE)
	const rows = sql.exec("SELECT version FROM relay_schema").toArray() as { version: number }[]
	const current = rows[0]?.version ?? 0
	if (current > MIGRATIONS.length) {
		throw new Error(
			`the database is at schema ${current}; this relay reads up to ${MIGRATIONS.length}`,
		)
	}
	for (let step = current; step < MIGRATIONS.length; step += 1) {
		transaction(() => {
			sql.exec(MIGRATIONS[step] ?? "")
			sql.exec("DELETE FROM relay_schema")
			sql.exec("INSERT INTO relay_schema (version) VALUES (?)", step + 1)
		})
	}
}
