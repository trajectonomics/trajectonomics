import { type Database, SQLiteError } from "bun:sqlite"
import type { AppError } from "../../errors"
import { busyFailure } from "./fail"

/** The result of one write's work: its value, and whether its changes are kept. */
export type Outcome<T> = { readonly commit: boolean; readonly value: T }

function isBusy(error: unknown): boolean {
	return error instanceof SQLiteError && /^SQLITE_(BUSY|LOCKED)/.test(error.code ?? "")
}

/**
 * Runs `work` in one `BEGIN IMMEDIATE` transaction, so no other writer gets in (ADR-0095 §5). Its outcome
 * decides COMMIT or ROLLBACK, and its value is what the call returns. A database another process holds is
 * `database_busy`, and a throw rolls back and is rethrown: it is a bug, not an expected failure.
 */
export async function immediate<T>(
	db: Database,
	work: () => Promise<Outcome<T>>,
): Promise<T | AppError> {
	try {
		db.run("BEGIN IMMEDIATE")
	} catch (error) {
		if (isBusy(error)) return busyFailure()
		throw error
	}
	try {
		const outcome = await work()
		db.run(outcome.commit ? "COMMIT" : "ROLLBACK")
		return outcome.value
	} catch (error) {
		rollback(db)
		throw error
	}
}

function rollback(db: Database): void {
	try {
		db.run("ROLLBACK")
	} catch {
		// The transaction already ended (SQLite rolls back on some errors itself): nothing is left open.
	}
}
