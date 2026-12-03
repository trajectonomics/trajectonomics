import { planAttach } from "../core/attach"
import { utcDate } from "../core/retention"
import { attachSchema } from "../core/schema"
import { findMany } from "../db/submissions"
import type { Env, RequestContext } from "../env"
import { readInternal } from "./internal"
import { hashSecrets } from "./receipts"
import { errorResponse, json } from "./responses"

/** `POST /internal/v1/attach`: links receipts to the account that proves them; first account wins. */
export async function handleAttach(
	request: Request,
	env: Env,
	context: RequestContext,
): Promise<Response> {
	const read = await readInternal(request, attachSchema)
	if (!read.ok) return read.response
	const { sub, receipts } = read.value
	const today = utcDate(context.nowMs)
	try {
		const rows = await findMany(
			env.DB,
			receipts.map((receipt) => receipt.id),
		)
		const hashes = await hashSecrets(receipts)
		const plan = planAttach(receipts, rows, hashes, sub, today)
		if (plan.updates.length > 0) {
			await env.DB.batch(
				plan.updates.map((update) =>
					env.DB.prepare(
						"update submission set owner_sub = ? where id = ? and secret_hash = ? " +
							"and (owner_sub is null or owner_sub = ?)",
					).bind(sub, update.id, update.hash, sub),
				),
			)
		}
		return json({ attached: plan.attached, gone: plan.gone, conflict: plan.conflict })
	} catch (error) {
		console.error("intake: attach failed", error)
		return errorResponse("storage_error")
	}
}
