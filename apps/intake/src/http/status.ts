import { RECEIPTS_BODY_LIMIT } from "../core/limits"
import { utcDate } from "../core/retention"
import { receiptsSchema } from "../core/schema"
import { parseBody } from "../core/validate"
import { statusFor } from "../core/view"
import type { Env, RequestContext } from "../env"
import { readJson } from "./body"
import { publicGate } from "./gate"
import { heldRows } from "./receipts"
import { errorResponse, json } from "./responses"

/** `POST /v1/receipts/status`: `held` or `gone` for every receipt, a wrong secret is `gone`. */
export async function handleReceiptStatus(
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
	const today = utcDate(context.nowMs)
	try {
		const rows = await heldRows(env.DB, parsed.value.receipts, today)
		const receipts = parsed.value.receipts.map((receipt, index) =>
			statusFor(receipt.id, rows[index] ?? null, today),
		)
		return json({ receipts })
	} catch (error) {
		console.error("intake: receipt status failed", error)
		return errorResponse("storage_error")
	}
}
