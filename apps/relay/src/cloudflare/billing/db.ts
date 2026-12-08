/**
 * The part of Cloudflare's D1 API billing uses. Worker code passes the `BILLING` binding through it; a test passes a
 * fake over `bun:sqlite`.
 */
export interface BillingStatement {
	bind(...values: unknown[]): BillingStatement
	all<T>(): Promise<{ readonly results: T[] }>
	run(): Promise<unknown>
}

export interface BillingDb {
	prepare(query: string): BillingStatement
	batch(statements: BillingStatement[]): Promise<unknown>
}

/** Rows of one query. */
export async function rowsOf<T>(db: BillingDb, sql: string, params: unknown[] = []): Promise<T[]> {
	const result = await db
		.prepare(sql)
		.bind(...params)
		.all<T>()
	return result.results
}

/** The first row of one query, if there is one. */
export async function rowOf<T>(
	db: BillingDb,
	sql: string,
	params: unknown[] = [],
): Promise<T | undefined> {
	return (await rowsOf<T>(db, sql, params))[0]
}

/** One statement, bound and ready for a batch. */
export function statement(db: BillingDb, sql: string, params: unknown[]): BillingStatement {
	return db.prepare(sql).bind(...params)
}
