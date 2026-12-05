/**
 * `POST /api/marketing/send`, the operator's product-update endpoint (ADR 0009).
 *
 * Recipients come from `traj-auth` itself: the `user` row joined to its newest `marketingConsent`
 * answer, filtered by the pure rule in `src/core/marketing-send-rules.ts`. The `marketingSend` row
 * is inserted before the first email, so a duplicate `updateId` sends nothing, and it is deleted
 * only when nothing was delivered, so a retry can proceed after a total failure.
 */
import type { Env } from "../env"
import { handleLive, handleTest } from "./send-live"
import { prepareMarketingSend } from "./send-request"

/** The marketing send endpoint. */
export async function handleMarketingSend(request: Request, env: Env): Promise<Response> {
	const prepared = await prepareMarketingSend(request, env)
	if (prepared instanceof Response) return prepared
	if (prepared.update.testTo !== undefined) {
		return handleTest(prepared, prepared.update.testTo, env)
	}
	return handleLive(prepared, env)
}
