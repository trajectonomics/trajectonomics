import { Database } from "bun:sqlite"
import { MIGRATIONS } from "./sqlite-schema"

/** Why this binary can't serve or restore the database, or `undefined` when it can. Reads only. */
export function schemaProblem(db: Database): string | undefined {
	const version = db.query<{ user_version: number }, []>("PRAGMA user_version").get()
	const current = version?.user_version ?? 0
	if (current < 1 || current > MIGRATIONS.length) {
		return `its schema is ${current}; this relay reads schema 1 to ${MIGRATIONS.length}`
	}
	const meta = db
		.query<{ name: string }, []>(
			"SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'meta'",
		)
		.get()
	return meta === null ? "it has no meta table" : undefined
}

/** Why a backup file can't be restored: opened read-only, then its schema, its tables and SQLite's `quick_check`. */
export function backupProblem(file: string): string | undefined {
	let db: Database
	try {
		db = new Database(file, { readonly: true })
	} catch (error) {
		return `it can't be opened: ${messageOf(error)}`
	}
	try {
		return schemaProblem(db) ?? integrityProblem(db)
	} catch (error) {
		return `it is not a readable SQLite database: ${messageOf(error)}`
	} finally {
		db.close()
	}
}

function integrityProblem(db: Database): string | undefined {
	const rows = db.query<{ quick_check: string }, []>("PRAGMA quick_check").all()
	return rows.length === 1 && rows[0]?.quick_check === "ok"
		? undefined
		: "SQLite's quick_check failed"
}

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error)
}
