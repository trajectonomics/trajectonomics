import type { D1Database, R2Bucket } from "@cloudflare/workers-types"
import { SWEEP_BATCH, SWEEP_MAX_BATCHES } from "../core/limits"
import { deleteImages } from "../store/images"
import { deleteRows } from "./submissions"

type Expired = { id: string; image_key: string | null }

/** Up to `limit` expired rows, the oldest expiry first. */
async function expiredBatch(db: D1Database, today: string, limit: number): Promise<Expired[]> {
	const result = await db
		.prepare(
			"select id, image_key from submission where expires_on <= ? order by expires_on, rowid limit ?",
		)
		.bind(today, limit)
		.all<Expired>()
	return result.results
}

/**
 * The hourly sweep: at most 5 batches of 100 expired rows. Each batch removes its R2 objects
 * first and its rows second, so a failed R2 delete leaves the rows for the next tick.
 */
export async function sweep(db: D1Database, images: R2Bucket, today: string): Promise<number> {
	let deleted = 0
	for (let batch = 0; batch < SWEEP_MAX_BATCHES; batch += 1) {
		const rows = await expiredBatch(db, today, SWEEP_BATCH)
		if (rows.length === 0) break
		const keys = rows.map((row) => row.image_key).filter((key): key is string => key !== null)
		await deleteImages(images, keys)
		await deleteRows(
			db,
			rows.map((row) => row.id),
		)
		deleted += rows.length
		if (rows.length < SWEEP_BATCH) break
	}
	return deleted
}
