import { utcDate } from "../core/retention"
import { listSchema } from "../core/schema"
import { internalView } from "../core/view"
import { listOwned } from "../db/owned"
import type { Env, RequestContext } from "../env"
import { readInternal } from "./internal"
import { errorResponse, json } from "./responses"

/** `POST /internal/v1/list`: the account's unexpired rows, without the secret hash or image bytes. */
export async function handleInternalList(
	request: Request,
	env: Env,
	context: RequestContext,
): Promise<Response> {
	const read = await readInternal(request, listSchema)
	if (!read.ok) return read.response
	try {
		const rows = await listOwned(env.DB, read.value.sub, utcDate(context.nowMs))
		return json({ submissions: rows.map(internalView) })
	} catch (error) {
		console.error("intake: internal list failed", error)
		return errorResponse("storage_error")
	}
}
