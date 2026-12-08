import type { DurableSql } from "./sql"

/** A guard's state: its restore count, and the generation a restore has written and not yet finished (relay ADR 0002, decision 10). */
export type GuardState = {
	readonly epoch: number
	readonly marker: { readonly generation: string } | null
}

const GENERATION = /^[0-9a-f]{32}$/

/** The guard's one row: the count and the marker live together, so one write moves both. */
const TABLE =
	"CREATE TABLE IF NOT EXISTS guard (id INTEGER PRIMARY KEY CHECK (id = 1), epoch INTEGER NOT NULL, generation TEXT)"

export function ensureGuardSchema(sql: DurableSql): void {
	sql.exec(TABLE).toArray()
}

const hasTable = (sql: DurableSql): boolean =>
	sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'guard'").toArray()
		.length > 0

/** The state a guard holds: a guard that was never written has count 0 and no marker, and reading it writes nothing. */
export function guardStateOf(sql: DurableSql): GuardState {
	if (!hasTable(sql)) return { epoch: 0, marker: null }
	const row = sql.exec("SELECT epoch, generation FROM guard WHERE id = 1").toArray()[0]
	if (row === undefined) return { epoch: 0, marker: null }
	const generation = row["generation"]
	return {
		epoch: Number(row["epoch"]),
		marker: typeof generation === "string" ? { generation } : null,
	}
}

/** Raises the restore count and writes the marker in one statement, and returns the new count. */
export function beginGuard(sql: DurableSql, generation: string): number {
	if (!GENERATION.test(generation)) throw new Error("a generation is 16 bytes of lowercase hex")
	ensureGuardSchema(sql)
	sql
		.exec(
			`INSERT INTO guard (id, epoch, generation) VALUES (1, 1, ?)
			 ON CONFLICT(id) DO UPDATE SET epoch = guard.epoch + 1, generation = excluded.generation`,
			generation,
		)
		.toArray()
	return guardStateOf(sql).epoch
}

/** Drops the marker and keeps the restore count, once the object has finished the restore. */
export function clearGuard(sql: DurableSql): void {
	if (!hasTable(sql)) return
	sql.exec("UPDATE guard SET generation = NULL WHERE id = 1").toArray()
}
