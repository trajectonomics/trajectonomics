import { Database, type SQLQueryBindings } from "bun:sqlite"
import type { Storage } from "../core/index"
import type { SqlDb, SqlValue } from "../sql/db"
import { MIGRATIONS } from "../sql/schema"
import { createSqlStorage } from "../sql/storage"

/** Opens (and creates, or migrates) a relay database: WAL, foreign keys, and a busy timeout. */
export function openDatabase(path: string): Database {
	const db = new Database(path, { create: true })
	db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;")
	migrate(db)
	return db
}

function migrate(db: Database): void {
	const version = db.query<{ user_version: number }, []>("PRAGMA user_version").get()
	const current = version?.user_version ?? 0
	if (current > MIGRATIONS.length) {
		throw new Error(
			`the database is at schema ${current}; this relay reads up to ${MIGRATIONS.length}`,
		)
	}
	for (let step = current; step < MIGRATIONS.length; step += 1) {
		db.transaction(() => {
			db.exec(MIGRATIONS[step] ?? "")
			db.exec(`PRAGMA user_version = ${step + 1}`)
		})()
	}
}

/** The count of requests that changed the database (`meta.writes`), which a clean stop records. */
export function writesOf(db: Database): number {
	return (
		db.query<{ value: number }, []>("SELECT value FROM meta WHERE key = 'writes'").get()?.value ?? 0
	)
}

/** Counts one write request, inside the request's own transaction. */
export function bumpWrites(db: Database): void {
	db.run("UPDATE meta SET value = value + 1 WHERE key = 'writes'")
}

/** The rows the connection has inserted, updated or deleted so far (SQLite's `total_changes()`). */
export function totalChanges(db: Database): number {
	return db.query<{ n: number }, []>("SELECT total_changes() AS n").get()?.n ?? 0
}

/** Raises the count to at least `writes`, so a restored database never reads older than the stop it replaces. */
export function raiseWrites(db: Database, writes: number): void {
	db.run("UPDATE meta SET value = ? WHERE key = 'writes' AND value < ?", [writes, writes])
}

/** `bun:sqlite` as the SQL the stores run on. A missing row is `undefined`, as on a Durable Object. */
export function bunSqlDb(db: Database): SqlDb {
	return {
		get: <T>(sql: string, params: readonly SqlValue[] = []) =>
			(db.query<T, SQLQueryBindings[]>(sql).get(...params) ?? undefined) as T | undefined,
		all: <T>(sql: string, params: readonly SqlValue[] = []) =>
			db.query<T, SQLQueryBindings[]>(sql).all(...params) as T[],
		run: (sql: string, params: readonly SqlValue[] = []) => {
			db.run(sql, [...params])
		},
	}
}

/** The storage port over an open database (relay ADR 0001, decision 3). */
export function createSqliteStorage(db: Database): Storage {
	return createSqlStorage(bunSqlDb(db))
}
