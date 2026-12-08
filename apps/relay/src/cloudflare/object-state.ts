import type { SqlDb } from "../sql/db"
import { NO_PAUSE, type PauseClock } from "./pause"

/** The tables only a `SpaceObject` keeps, beside the shared stores: its membership outbox and its state. */
export const SPACE_OBJECT_TABLES = [
	"CREATE TABLE IF NOT EXISTS outbox (account_id TEXT PRIMARY KEY, role TEXT, clock INTEGER NOT NULL, attempts INTEGER NOT NULL, next_at INTEGER NOT NULL)",
	"CREATE TABLE IF NOT EXISTS space_state (key TEXT PRIMARY KEY, value INTEGER)",
]

/** The tables only an `AccountObject` keeps: the stamp each space's listing holds (relay ADR 0002, decision 6). */
export const ACCOUNT_OBJECT_TABLES = [
	"CREATE TABLE IF NOT EXISTS membership_stamps (space_id TEXT PRIMARY KEY, epoch INTEGER NOT NULL, clock INTEGER NOT NULL)",
]

export const MEMBERSHIP_CLOCK = "membership_clock"
export const LAPSED_SINCE = "lapsed_since"
export const PAUSED_MS = "paused_ms"
export const NEXT_MAINTENANCE = "next_maintenance"
/** The space's restore count, as its guard last wrote it: the stamp's epoch (relay ADR 0002, decision 6). */
export const EPOCH = "epoch"

/** Whether a table exists. A `SpaceObject` for a space never created has none, and writes nothing. */
export function tableExists(db: SqlDb, name: string): boolean {
	return (
		db.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", [name]).length > 0
	)
}

/** A `space_state` value, or `undefined` when unset. */
export function readState(db: SqlDb, key: string): number | undefined {
	const row = db.get<{ value: number | null }>("SELECT value FROM space_state WHERE key = ?", [key])
	return row?.value ?? undefined
}

/** Sets a `space_state` value; `null` removes it. */
export function writeState(db: SqlDb, key: string, value: number | null): void {
	if (value === null) {
		db.run("DELETE FROM space_state WHERE key = ?", [key])
		return
	}
	db.run(
		"INSERT INTO space_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
		[key, value],
	)
}

/** The space's stamp epoch: its restore count, or 0 before any restore. */
export function storedEpoch(db: SqlDb): number {
	return readState(db, EPOCH) ?? 0
}

/** Raises the space's membership clock and returns the new value: every membership effect takes one. */
export function nextClock(db: SqlDb): number {
	const clock = (readState(db, MEMBERSHIP_CLOCK) ?? 0) + 1
	writeState(db, MEMBERSHIP_CLOCK, clock)
	return clock
}

/** The pause clock as stored. */
export function readPause(db: SqlDb): PauseClock {
	return {
		lapsedSince: readState(db, LAPSED_SINCE) ?? null,
		pausedMs: readState(db, PAUSED_MS) ?? NO_PAUSE.pausedMs,
	}
}

/** Stores the pause clock. */
export function writePause(db: SqlDb, clock: PauseClock): void {
	writeState(db, LAPSED_SINCE, clock.lapsedSince)
	writeState(db, PAUSED_MS, clock.pausedMs)
}
