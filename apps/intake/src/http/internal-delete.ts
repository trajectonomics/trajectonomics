import { isExpired, utcDate } from "../core/retention"
import { internalDeleteSchema } from "../core/schema"
import type { SubmissionRow } from "../core/types"
import { deleteRows, findMany } from "../db/submissions"
import type { Env, RequestContext } from "../env"
import { deleteImages } from "../store/images"
import { readInternal } from "./internal"
import { errorResponse, json } from "./responses"

/** `POST /internal/v1/delete`: deletes only the ids the account owns and still holds. */
export async function handleInternalDelete(
	request: Request,
	env: Env,
	context: RequestContext,
): Promise<Response> {
	const read = await readInternal(request, internalDeleteSchema)
	if (!read.ok) return read.response
	const { sub, ids } = read.value
	const today = utcDate(context.nowMs)
	try {
		const rows = await findMany(env.DB, ids)
		const held = rows.filter(
			(row): row is SubmissionRow =>
				row !== null && row.owner_sub === sub && !isExpired(row.expires_on, today),
		)
		const keys = held.map((row) => row.image_key).filter((key): key is string => key !== null)
		await deleteImages(env.IMAGES, keys)
		await deleteRows(
			env.DB,
			held.map((row) => row.id),
		)
		return json({ deleted: held.map((row) => row.id) })
	} catch (error) {
		console.error("intake: internal delete failed", error)
		return errorResponse("storage_error")
	}
}
