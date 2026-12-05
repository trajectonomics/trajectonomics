import type { D1Database } from "@cloudflare/workers-types"
import type { SubmissionRow } from "../core/types"
import { COLUMNS } from "./submissions"

/** The account's unexpired rows, oldest first. */
export async function listOwned(
	db: D1Database,
	sub: string,
	today: string,
): Promise<SubmissionRow[]> {
	const result = await db
		.prepare(
			`select ${COLUMNS} from submission where owner_sub = ? and expires_on > ? order by rowid`,
		)
		.bind(sub, today)
		.all<SubmissionRow>()
	return result.results
}

/** Up to `limit` of the account's rows, for a chunked delete. */
export async function ownedChunk(
	db: D1Database,
	sub: string,
	limit: number,
): Promise<{ id: string; image_key: string | null }[]> {
	const result = await db
		.prepare("select id, image_key from submission where owner_sub = ? order by rowid limit ?")
		.bind(sub, limit)
		.all<{ id: string; image_key: string | null }>()
	return result.results
}
