/**
 * What the canary's storage scan needs of a Durable Object's `ctx.storage.sql` (ADR 0003, decision 4): `exec` answers
 * a query with a cursor over its rows, each an object of column values. A structural type, so the scan runs over the
 * runtime's SQL or a fake of it, and has no I/O of its own. The scan walks the cursor row by row, so a large table is
 * never held in memory at once.
 */
export interface ScanSql {
	exec(query: string, ...bindings: unknown[]): Iterable<Record<string, unknown>>
}

/** Counts only, never a value: the tables and rows read, and for each needle how many rows hold it. */
export type StorageScan = {
	readonly tables: number
	readonly rows: number
	/** Indexed like the needles: the rows that hold each one, at most once per row. */
	readonly hits: number[]
}

const encoder = new TextEncoder()

/** The tables the scan never reads: SQLite's own, and Cloudflare's internal ones. */
const INTERNAL = /^(sqlite_|_cf_)/

/**
 * Reads every row of every table but the internal ones, and counts for each needle the rows that hold it. A column
 * holds a needle when its value contains the needle's UTF-8 bytes: a string as text, an `ArrayBuffer` or a view as
 * bytes. A needle split across two columns is not a hit, and a row counts once per needle however often it occurs.
 */
export function scanStorage(sql: ScanSql, needles: readonly string[]): StorageScan {
	const patterns = needles.map(patternOf)
	let hits = patterns.map(() => 0)
	let tables = 0
	let rows = 0
	for (const table of tableNames(sql)) {
		tables += 1
		for (const row of rowsOf(sql, table)) {
			rows += 1
			hits = tally(hits, valuesOf(row), patterns)
		}
	}
	return { tables, rows, hits }
}

/** The names of the tables to read, in the order `sqlite_master` lists them. */
function tableNames(sql: ScanSql): string[] {
	// Read in full before any table's cursor opens: a handful of names.
	const listed = Array.from(sql.exec("SELECT name FROM sqlite_master WHERE type = 'table'"))
	return listed.flatMap((row) => {
		const name = row["name"]
		return typeof name === "string" && !INTERNAL.test(name) ? [name] : []
	})
}

/** Every row of a table, as an object of column values, one at a time. */
function rowsOf(sql: ScanSql, table: string): Iterable<Record<string, unknown>> {
	return sql.exec(`SELECT * FROM ${quoted(table)}`)
}

/** A table name as a quoted SQL identifier. */
const quoted = (name: string): string => `"${name.replaceAll('"', '""')}"`

/** The bytes each column value holds. A number or a null holds no text, so it holds no needle. */
function valuesOf(row: Record<string, unknown>): Uint8Array[] {
	return Object.values(row)
		.map(bytesOf)
		.filter((bytes): bytes is Uint8Array => bytes !== undefined)
}

function bytesOf(value: unknown): Uint8Array | undefined {
	if (typeof value === "string") return encoder.encode(value)
	if (value instanceof ArrayBuffer) return new Uint8Array(value)
	if (ArrayBuffer.isView(value)) {
		return new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
	}
	return undefined
}

/** A needle's UTF-8 bytes. An empty needle would hold in every row, so it is refused. */
function patternOf(needle: string): Uint8Array {
	const bytes = encoder.encode(needle)
	if (bytes.length === 0) throw new TypeError("a needle is empty")
	return bytes
}

/** The hit counts with one more for each needle that this row's values hold. */
function tally(
	hits: readonly number[],
	values: readonly Uint8Array[],
	patterns: readonly Uint8Array[],
): number[] {
	return hits.map((count, index) => {
		const pattern = patterns[index]
		return pattern !== undefined && values.some((bytes) => containsBytes(bytes, pattern))
			? count + 1
			: count
	})
}

/** Whether `needle` occurs in `haystack` as a run of bytes. */
function containsBytes(haystack: Uint8Array, needle: Uint8Array): boolean {
	const last = haystack.length - needle.length
	for (let start = 0; start <= last; start += 1) {
		if (matchesAt(haystack, needle, start)) return true
	}
	return false
}

function matchesAt(haystack: Uint8Array, needle: Uint8Array, start: number): boolean {
	for (let offset = 0; offset < needle.length; offset += 1) {
		if (haystack[start + offset] !== needle[offset]) return false
	}
	return true
}
