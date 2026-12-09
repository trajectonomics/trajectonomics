import { Database, type SQLQueryBindings } from "bun:sqlite"

/** The tables compare.py compares, in its order (`apps/openjot/docs/sync-screens.md`, section 12.3). */
export const TABLES: readonly string[] = [
	"accounts",
	"categories",
	"pockets",
	"tags",
	"records",
	"recurring_rules",
	"budgets",
	"payee_rules",
	"balance_anchors",
	"holdings",
	"holding_checks",
	"people",
	"debts",
	"debt_payments",
	"slips",
	"slip_corrections",
	"own_bank_accounts",
	"record_tags",
	"record_claims",
	"record_legs",
]

/** The columns compare.py leaves out of each table. A new one is reported as a difference, never added here. */
export const SKIP: Readonly<Record<string, ReadonlySet<string>>> = {
	accounts: new Set(["uses_shared_album"]),
	people: new Set(["contact_key", "photo_path"]),
	debts: new Set(["photo_path"]),
	slips: new Set(["media_store_id", "image_path"]),
}

/**
 * Runs `use` on a handle. A path is opened read-only and closed afterwards; a handle is used as it is. The oracle opens
 * with `safeIntegers`, so two 64-bit values past 2^53 never read as the same JavaScript number; a journey's `rows` reads
 * plain numbers.
 */
export function withDb<T>(
	db: string | Database,
	use: (handle: Database) => T,
	safeIntegers = false,
): T {
	if (typeof db !== "string") return use(db)
	const handle = new Database(db, { readonly: true, safeIntegers })
	try {
		return use(handle)
	} finally {
		handle.close()
	}
}

/** The rows a query gives, each column by name, for a journey's assertions. */
export function rows(
	db: string | Database,
	sql: string,
	params: readonly SQLQueryBindings[] = [],
): Record<string, unknown>[] {
	return withDb(db, (handle) =>
		handle.query<Record<string, unknown>, SQLQueryBindings[]>(sql).all(...params),
	)
}

/** The rows a query gives as arrays of values, in column order. */
export function valueRows(db: Database, sql: string): unknown[][] {
	return db.query(sql).values()
}

/** The columns of `table` that compare.py keeps: every column of the table, less the ones `SKIP` names. */
export function keptColumns(db: Database, table: string): string[] {
	const info = rows(db, `PRAGMA table_info("${table}")`)
	if (info.length === 0) throw new Error(`the table ${table} is missing`)
	const skip = SKIP[table] ?? new Set<string>()
	return info.map((row) => String(row["name"])).filter((name) => !skip.has(name))
}

/** The number of rows in `table`, for the held and review counts. */
export function countOf(db: Database, table: string): number {
	const [row] = rows(db, `SELECT COUNT(*) AS n FROM "${table}"`)
	return Number(row?.["n"] ?? 0)
}

/** One key per row over `columns`, so two rows compare equal exactly when every value does. */
export function rowKeys(db: Database, table: string, columns: readonly string[]): string[] {
	const select = columns.map((column) => `"${column}"`).join(", ")
	return valueRows(db, `SELECT ${select} FROM "${table}"`).map((values) =>
		JSON.stringify(values.map(keyPart)),
	)
}

function keyPart(value: unknown): unknown {
	if (typeof value === "bigint") return { int: value.toString() }
	return value instanceof Uint8Array ? { blob: Buffer.from(value).toString("hex") } : value
}
