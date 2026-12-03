import { SWEEP_BATCH } from "../core/limits"
import { forgetSchema } from "../core/schema"
import { ownedChunk } from "../db/owned"
import { deleteRows } from "../db/submissions"
import type { Env } from "../env"
import { deleteImages } from "../store/images"
import { readInternal } from "./internal"
import { errorResponse, json } from "./responses"

/** `POST /internal/v1/forget`: every row the account owns, in chunks of 100, for account deletion. */
export async function handleForget(request: Request, env: Env): Promise<Response> {
	const read = await readInternal(request, forgetSchema)
	if (!read.ok) return read.response
	try {
		let deleted = 0
		for (;;) {
			const chunk = await ownedChunk(env.DB, read.value.sub, SWEEP_BATCH)
			if (chunk.length === 0) break
			const keys = chunk.map((row) => row.image_key).filter((key): key is string => key !== null)
			await deleteImages(env.IMAGES, keys)
			await deleteRows(
				env.DB,
				chunk.map((row) => row.id),
			)
			deleted += chunk.length
			if (chunk.length < SWEEP_BATCH) break
		}
		return json({ deleted })
	} catch (error) {
		console.error("intake: forget failed", error)
		return errorResponse("storage_error")
	}
}
