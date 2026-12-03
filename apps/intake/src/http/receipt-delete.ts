import { RECEIPTS_BODY_LIMIT } from "../core/limits"
import { utcDate } from "../core/retention"
import { receiptsSchema } from "../core/schema"
import type { SubmissionRow } from "../core/types"
import { parseBody } from "../core/validate"
import { deleteRows } from "../db/submissions"
import type { Env, RequestContext } from "../env"
import { deleteImages } from "../store/images"
import { readJson } from "./body"
import { publicGate } from "./gate"
import { heldRows } from "./receipts"
import { errorResponse, json } from "./responses"

/** `POST /v1/receipts/delete`: removes the rows and images the secrets still own, idempotently. */
export async function handleReceiptDelete(
	request: Request,
	env: Env,
	context: RequestContext,
): Promise<Response> {
	const gate = await publicGate(request, env, {
		contentType: "json",
		limit: RECEIPTS_BODY_LIMIT,
		limiter: "receipt",
	})
	if (!gate.ok) return gate.response
	const body = await readJson(request, RECEIPTS_BODY_LIMIT)
	if (!body.ok) return errorResponse(body.code)
	const parsed = parseBody(receiptsSchema, body.value)
	if (!parsed.ok) return errorResponse(parsed.code)
	const receipts = parsed.value.receipts
	const today = utcDate(context.nowMs)
	try {
		const rows = await heldRows(env.DB, receipts, today)
		const held = rows.filter((row): row is SubmissionRow => row !== null)
		const keys = held.map((row) => row.image_key).filter((key): key is string => key !== null)
		await deleteImages(env.IMAGES, keys)
		await deleteRows(
			env.DB,
			held.map((row) => row.id),
		)
		const gone = receipts.filter((_, index) => rows[index] === null).map((receipt) => receipt.id)
		return json({ deleted: held.map((row) => row.id), gone })
	} catch (error) {
		console.error("intake: receipt delete failed", error)
		return errorResponse("storage_error")
	}
}
