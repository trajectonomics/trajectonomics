import type { D1Database } from "@cloudflare/workers-types"
import type { ProductDbRow } from "../core/product-payload"
import type { ProductRow } from "../core/types"

const UPSERT = `INSERT INTO product_metric (day, metric, value, fetched_at)
VALUES (?, ?, ?, ?)
ON CONFLICT(day, metric) DO UPDATE SET value = excluded.value, fetched_at = excluded.fetched_at`

/**
 * Writes one tick's rows in a single D1 batch; an hour that measured nothing writes nothing. A row
 * that names its own day (a page-view history) keeps it, so one tick backfills the whole series.
 */
export async function upsertProductMetrics(
	db: D1Database,
	day: string,
	fetchedAtIso: string,
	rows: readonly ProductRow[],
): Promise<void> {
	if (rows.length === 0) return
	await db.batch(
		rows.map((row) => db.prepare(UPSERT).bind(row.day ?? day, row.metric, row.value, fetchedAtIso)),
	)
}

/** The stored daily aggregates from `sinceDay` onward, oldest first. */
export async function readProductMetrics(
	db: D1Database,
	sinceDay: string,
): Promise<ProductDbRow[]> {
	const result = await db
		.prepare(
			"SELECT day, metric, value, fetched_at FROM product_metric WHERE day >= ? ORDER BY day, metric",
		)
		.bind(sinceDay)
		.all<ProductDbRow>()
	return result.results
}
