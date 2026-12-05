import { DAILY_FEEDBACK_CAP, FEEDBACK_BODY_LIMIT } from "../core/limits"
import {
	RECEIPT_ID_BYTES,
	RECEIPT_SECRET_BYTES,
	receiptHashInput,
	receiptId,
	receiptSecret,
} from "../core/receipt"
import { expiresOn, utcDate } from "../core/retention"
import { feedbackSchema } from "../core/schema"
import { parseBody } from "../core/validate"
import { countDaily, insertFeedback } from "../db/submissions"
import type { Env, RequestContext } from "../env"
import { sendNotice } from "../notify/send"
import { sha256Hex } from "../store/hash"
import { readJson } from "./body"
import { publicGate } from "./gate"
import { errorResponse, json } from "./responses"

/** `POST /v1/feedback`: one feedback row, a receipt, and the owner's notice after the response. */
export async function handleFeedback(
	request: Request,
	env: Env,
	context: RequestContext,
): Promise<Response> {
	const gate = await publicGate(request, env, {
		contentType: "json",
		limit: FEEDBACK_BODY_LIMIT,
		limiter: "submit",
	})
	if (!gate.ok) return gate.response
	const body = await readJson(request, FEEDBACK_BODY_LIMIT)
	if (!body.ok) return errorResponse(body.code)
	const parsed = parseBody(feedbackSchema, body.value)
	if (!parsed.ok) return errorResponse(parsed.code)
	const input = parsed.value
	const today = utcDate(context.nowMs)
	if ((await countDaily(env.DB, "feedback", today)) >= DAILY_FEEDBACK_CAP) {
		return errorResponse("daily_cap")
	}
	const id = receiptId(context.randomBytes(RECEIPT_ID_BYTES))
	const secret = receiptSecret(context.randomBytes(RECEIPT_SECRET_BYTES))
	const secretHash = await sha256Hex(receiptHashInput(secret))
	const expires = expiresOn(today)
	const platform = input.platform ?? null
	const replyEmail = input.replyEmail ?? null
	try {
		await insertFeedback(env.DB, {
			id,
			secretHash,
			app: input.app,
			appVersion: input.appVersion,
			platform,
			lang: input.lang,
			createdOn: today,
			expiresOn: expires,
			message: input.message,
			replyEmail,
		})
	} catch (error) {
		console.error("intake: feedback insert failed", error)
		return errorResponse("storage_error")
	}
	const notice = { id, app: input.app, appVersion: input.appVersion, platform, lang: input.lang }
	context.waitUntil(
		sendNotice(env, {
			...notice,
			createdOn: today,
			message: input.message,
			replyEmail,
		}).catch(() => undefined),
	)
	return json({ id, secret, kind: "feedback", expiresOn: expires }, 201)
}
