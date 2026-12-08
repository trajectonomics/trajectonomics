import { Database, type SQLQueryBindings } from "bun:sqlite"
import type { DurableSql, DurableSqlValue } from "./sql"

/** Statements a Durable Object refuses from the SQL it exposes: the pragmas and the transaction control. */
const REFUSED = /^\s*(PRAGMA|BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE|ATTACH|DETACH)\b/i

/** A Durable Object's `exec` takes at most this many bindings. */
const MAX_BINDINGS = 100

export type TestDurableSql = DurableSql & { transaction<T>(fn: () => T): T }

/**
 * A fake of a Durable Object's `ctx.storage.sql` over an in-memory `bun:sqlite`: BLOBs come back as copied
 * `ArrayBuffer`s, the pragmas and transaction control are refused, and more than 100 bindings throw.
 */
export function testDurableSql(): TestDurableSql {
	const db = new Database(":memory:")
	return {
		exec(query: string, ...bindings: unknown[]) {
			if (REFUSED.test(query)) throw new Error("not authorized: SQLITE_AUTH")
			if (bindings.length > MAX_BINDINGS) throw new Error("too many bindings")
			const rows = runQuery(db, query, bindings)
			return { toArray: () => rows }
		},
		transaction: <T>(fn: () => T): T => db.transaction(fn)(),
	}
}

/** With bindings, one statement; without, every statement runs (a read returns its rows). */
function runQuery(
	db: Database,
	query: string,
	bindings: unknown[],
): Record<string, DurableSqlValue>[] {
	if (bindings.length === 0 && !/^\s*(SELECT|WITH)\b/i.test(query)) {
		db.exec(query)
		return []
	}
	const statement = db.query<Record<string, unknown>, SQLQueryBindings[]>(query)
	const rows =
		bindings.length === 0 ? statement.all() : statement.all(...(bindings as SQLQueryBindings[]))
	return rows.map(copyRow)
}

function copyRow(row: Record<string, unknown>): Record<string, DurableSqlValue> {
	return Object.fromEntries(
		Object.entries(row).map(([column, value]) => [column, copyValue(value)]),
	) as Record<string, DurableSqlValue>
}

function copyValue(value: unknown): DurableSqlValue {
	if (value instanceof Uint8Array) {
		const copy = new ArrayBuffer(value.byteLength)
		new Uint8Array(copy).set(value)
		return copy
	}
	return value as DurableSqlValue
}
